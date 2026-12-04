import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimePostgresChangesPayload, Session } from '@supabase/supabase-js';
import {
  clearAccountLocalData,
  getOutboxMutations,
  loadReadTimestamps,
  loadSnapshot,
  queueOutboxMutation,
  removeOutboxMutation,
  saveRoomReadTimestamp,
  saveSnapshot,
  updateOutboxMutation,
  type CachedSnapshot,
} from '../lib/offlineDb';
import { EMPTY_SNAPSHOT } from '../lib/seedData';
import { ADMIN_EMAIL, ENABLE_CHAT, isSupabaseConfigured, supabase } from '../lib/supabase';
import { canManageChannels, getRemainingDailyChannels } from '../lib/syncEngine';
import type {
  ChatMessage,
  ContributionOverride,
  GlobalRole,
  Idea,
  IdeaChannel,
  MemberStatus,
  OutboxMutation,
  OutboxMutationType,
  OutboxPayloadMap,
  Profile,
  Project,
  ProjectJoinRequest,
  ProjectMember,
  ProjectMemberRole,
  ProjectStatus,
  ProjectTask,
  ProjectTaskUpdate,
  SendChatMessageFn,
  SendChatMessageInput,
  TaskPhase,
  TaskRoleType,
} from '../types/vantage';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function normalizeChannel(row: IdeaChannel): IdeaChannel {
  return {
    ...row,
    created_by: row.created_by ?? null,
    is_default: row.is_default ?? row.slug === 'general',
  };
}

function hasOwnKey(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function sanitizeReactions(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const source = raw as Record<string, unknown>;
  const clean: Record<string, string[]> = {};
  for (const key of Object.keys(source)) {
    if (key === '__proto__' || !hasOwnKey(source, key)) continue;
    const val = source[key];
    if (Array.isArray(val)) {
      const users = val.filter((item): item is string => typeof item === 'string');
      if (users.length > 0) {
        clean[key] = users;
      }
    }
  }
  return clean;
}

function normalizeMessage(row: ChatMessage): ChatMessage {
  return {
    ...row,
    channel_id: row.channel_id ?? null,
    idea_id: row.idea_id ?? null,
    recipient_id: row.recipient_id ?? null,
    reply_to_id: row.reply_to_id ?? null,
    reactions: sanitizeReactions(row.reactions),
    edited_at: row.edited_at ?? null,
    pending_sync: false,
  };
}

function sortAscByCreatedAt<T extends { created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''));
}

function sortDescByCreatedAt<T extends { created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
}

function upsertRow<T extends { id: string }>(
  list: T[],
  incoming: T,
  sortFn?: (rows: T[]) => T[],
  altMatcher?: (item: T) => boolean
): T[] {
  const idx = list.findIndex((item) => item.id === incoming.id || (altMatcher ? altMatcher(item) : false));
  const next = idx >= 0 ? list.map((item, i) => (i === idx ? incoming : item)) : [...list, incoming];
  return sortFn ? sortFn(next) : next;
}

function applyOutboxOverlay(base: CachedSnapshot, outbox: OutboxMutation[]): CachedSnapshot {
  if (outbox.length === 0) return base;

  const sortedOutbox = [...outbox].sort((a, b) => a.created_at.localeCompare(b.created_at));
  let next: CachedSnapshot = {
    profiles: [...base.profiles],
    projects: [...base.projects],
    tasks: [...base.tasks],
    overrides: [...base.overrides],
    channels: [...base.channels],
    ideas: [...base.ideas],
    messages: [...base.messages],
  };

  for (const mut of sortedOutbox) {
    switch (mut.type) {
      case 'upsert_profile': {
        next = {
          ...next,
          profiles: next.profiles.map((p) =>
            p.id === mut.payload.id ? { ...p, ...mut.payload.updates } : p
          ),
        };
        break;
      }
      case 'toggle_task': {
        next = {
          ...next,
          tasks: next.tasks.map((t) =>
            t.id === mut.payload.id
              ? {
                  ...t,
                  is_done: mut.payload.is_done,
                  completed_at: mut.payload.completed_at,
                  ...(mut.payload.assigned_to !== undefined
                    ? { assigned_to: mut.payload.assigned_to }
                    : {}),
                }
              : t
          ),
        };
        break;
      }
      case 'create_task': {
        next = {
          ...next,
          tasks: upsertRow(next.tasks, mut.payload.task, sortAscByCreatedAt),
        };
        break;
      }
      case 'verify_task': {
        next = {
          ...next,
          tasks: next.tasks.map((t) =>
            t.id === mut.payload.id
              ? { ...t, verified_by_admin: mut.payload.verified_by_admin }
              : t
          ),
        };
        break;
      }
      case 'update_project_task': {
        next = {
          ...next,
          tasks: next.tasks.map((t) =>
            t.id === mut.payload.id ? { ...t, ...mut.payload.updates } : t
          ),
        };
        break;
      }
      case 'delete_project_task': {
        next = {
          ...next,
          tasks: next.tasks.filter((t) => t.id !== mut.payload.id),
        };
        break;
      }
      case 'create_project': {
        next = {
          ...next,
          projects: upsertRow(next.projects, mut.payload.project, sortDescByCreatedAt),
        };
        break;
      }
      case 'update_project_status': {
        next = {
          ...next,
          projects: next.projects.map((p) =>
            p.id === mut.payload.id
              ? { ...p, status: mut.payload.status, updated_at: mut.payload.updated_at }
              : p
          ),
        };
        break;
      }
      case 'create_idea': {
        next = {
          ...next,
          ideas: upsertRow(next.ideas, mut.payload.idea, sortDescByCreatedAt),
        };
        break;
      }
      case 'toggle_upvote': {
        next = {
          ...next,
          ideas: next.ideas.map((i) =>
            i.id === mut.payload.id ? { ...i, upvotes: mut.payload.upvotes } : i
          ),
        };
        break;
      }
      case 'promote_idea': {
        next = {
          ...next,
          ideas: next.ideas.map((i) =>
            i.id === mut.payload.id
              ? {
                  ...i,
                  status: 'promoted' as const,
                  promoted_project_id: mut.payload.promoted_project_id,
                }
              : i
          ),
        };
        break;
      }
      case 'create_channel': {
        next = {
          ...next,
          channels: upsertRow(
            next.channels,
            normalizeChannel(mut.payload.channel),
            sortAscByCreatedAt
          ),
        };
        break;
      }
      case 'send_message': {
        const queuedMsg: ChatMessage = {
          ...normalizeMessage(mut.payload.message),
          pending_sync: true,
        };
        if (!next.messages.some((m) => m.id === queuedMsg.id)) {
          next = {
            ...next,
            messages: sortAscByCreatedAt([...next.messages, queuedMsg]),
          };
        }
        break;
      }
      case 'toggle_reaction': {
        const cleanReactions = sanitizeReactions(mut.payload.reactions);
        next = {
          ...next,
          messages: next.messages.map((m) =>
            m.id === mut.payload.id ? { ...m, reactions: cleanReactions } : m
          ),
        };
        break;
      }
      case 'admin_member_status': {
        next = {
          ...next,
          profiles: next.profiles.map((p) =>
            p.id === mut.payload.id ? { ...p, status: mut.payload.status } : p
          ),
        };
        break;
      }
      case 'admin_member_role': {
        next = {
          ...next,
          profiles: next.profiles.map((p) =>
            p.id === mut.payload.id
              ? { ...p, global_role: mut.payload.global_role }
              : p
          ),
        };
        break;
      }
      case 'set_project_member_role': {
        const list = next.projectMembers ?? [];
        const exists = list.some(
          (pm) =>
            pm.project_id === mut.payload.project_id &&
            pm.profile_id === mut.payload.profile_id
        );
        const updatedList: ProjectMember[] = exists
          ? list.map((pm) =>
              pm.project_id === mut.payload.project_id &&
              pm.profile_id === mut.payload.profile_id
                ? { ...pm, role: mut.payload.role }
                : pm
            )
          : [
              ...list,
              {
                id: `pm-${mut.payload.project_id}-${mut.payload.profile_id}`,
                project_id: mut.payload.project_id,
                profile_id: mut.payload.profile_id,
                role: mut.payload.role,
                joined_at: mut.created_at,
              },
            ];
        next = { ...next, projectMembers: updatedList };
        break;
      }
      case 'review_project_proposal': {
        const targetProj = next.projects.find((p) => p.id === mut.payload.project_id);
        next = {
          ...next,
          projects: next.projects.map((p) =>
            p.id === mut.payload.project_id
              ? {
                  ...p,
                  approval_status: mut.payload.decision,
                  ...(mut.payload.decision === 'approved' && mut.payload.is_public !== undefined
                    ? { is_public: mut.payload.is_public }
                    : {}),
                }
              : p
          ),
        };
        if (targetProj?.created_by && mut.payload.decision === 'approved') {
          const existing = (next.projectMembers ?? []).find(
            (pm) => pm.project_id === targetProj.id && pm.profile_id === targetProj.created_by
          );
          const updatedMembers = existing
            ? (next.projectMembers ?? []).map((pm) =>
                pm.project_id === targetProj.id && pm.profile_id === targetProj.created_by
                  ? { ...pm, role: 'project_lead' as const }
                  : pm
              )
            : [
                ...(next.projectMembers ?? []),
                {
                  id: `pm-${targetProj.id}-${targetProj.created_by}`,
                  project_id: targetProj.id,
                  profile_id: targetProj.created_by,
                  role: 'project_lead' as const,
                  joined_at: mut.created_at,
                },
              ];
          next = {
            ...next,
            projectMembers: updatedMembers,
          };
        }
        break;
      }
      case 'remove_project_member': {
        next = {
          ...next,
          projectMembers: (next.projectMembers ?? []).filter(
            (pm) =>
              !(
                pm.project_id === mut.payload.project_id &&
                pm.profile_id === mut.payload.profile_id
              )
          ),
        };
        break;
      }
      case 'request_project_join': {
        const req = mut.payload.request;
        next = {
          ...next,
          projectJoinRequests: [
            req,
            ...(next.projectJoinRequests ?? []).filter(
              (r) => !(r.project_id === req.project_id && r.profile_id === req.profile_id)
            ),
          ],
        };
        break;
      }
      case 'review_project_join': {
        const target = (next.projectJoinRequests ?? []).find(
          (r) => r.id === mut.payload.request_id
        );
        next = {
          ...next,
          projectJoinRequests: (next.projectJoinRequests ?? []).map((r) =>
            r.id === mut.payload.request_id ? { ...r, status: mut.payload.decision } : r
          ),
        };
        if (target && mut.payload.decision === 'approved') {
          const exists = (next.projectMembers ?? []).some(
            (pm) => pm.project_id === target.project_id && pm.profile_id === target.profile_id
          );
          if (!exists) {
            next = {
              ...next,
              projectMembers: [
                ...(next.projectMembers ?? []),
                {
                  id: `pm-${target.project_id}-${target.profile_id}`,
                  project_id: target.project_id,
                  profile_id: target.profile_id,
                  role: 'builder',
                  joined_at: mut.created_at,
                },
              ],
            };
          }
        }
        break;
      }
      case 'admin_override_contribution': {
        next = {
          ...next,
          overrides: upsertRow(
            next.overrides,
            mut.payload.override,
            undefined,
            (item) =>
              item.project_id === mut.payload.override.project_id &&
              item.user_id === mut.payload.override.user_id
          ),
        };
        break;
      }
    }
  }

  return next;
}

type ErrorKind = 'missing_column' | 'duplicate_pk' | 'transient' | 'permanent';

interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  status?: number;
}

function classifySupabaseError(error: unknown): { kind: ErrorKind; message: string } {
  const err = (error ?? {}) as SupabaseLikeError;
  const code = typeof err.code === 'string' ? err.code : '';
  const status = typeof err.status === 'number' ? err.status : undefined;
  const message =
    typeof err.message === 'string' && err.message.trim()
      ? err.message
      : error instanceof Error
        ? error.message
        : 'Supabase sync error';

  if (
    code === '42703' ||
    code === 'PGRST204' ||
    /column .* does not exist|Could not find the .* column/i.test(message)
  ) {
    return { kind: 'missing_column', message };
  }

  if (code === '23505') {
    return { kind: 'duplicate_pk', message };
  }

  if (
    error instanceof TypeError ||
    /failed to fetch|networkerror|network request failed|load failed|timeout|aborted|fetch/i.test(
      message
    ) ||
    status === 0 ||
    status === 408 ||
    status === 429 ||
    (typeof status === 'number' && status >= 500) ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return { kind: 'transient', message };
  }

  if (
    code === '42501' ||
    code === '23503' ||
    code === '23514' ||
    code === '22P02' ||
    code === 'PGRST116' ||
    status === 400 ||
    status === 403 ||
    status === 404 ||
    status === 422 ||
    /^[24]/.test(code)
  ) {
    return { kind: 'permanent', message };
  }

  return { kind: 'transient', message };
}

function getCreatedEntityId(mut: OutboxMutation): string | null {
  switch (mut.type) {
    case 'create_project':
      return mut.payload.project.id;
    case 'create_task':
      return mut.payload.task.id;
    case 'create_idea':
      return mut.payload.idea.id;
    case 'create_channel':
      return mut.payload.channel.id;
    case 'send_message':
      return mut.payload.message.id;
    default:
      return null;
  }
}

function getReferencedParentIds(mut: OutboxMutation): string[] {
  switch (mut.type) {
    case 'create_task':
      return [mut.payload.task.project_id];
    case 'toggle_task':
    case 'verify_task':
    case 'update_project_task':
    case 'delete_project_task':
    case 'update_project_status':
    case 'toggle_upvote':
    case 'toggle_reaction':
      return [mut.payload.id];
    case 'promote_idea':
      return [mut.payload.id, mut.payload.promoted_project_id];
    case 'admin_override_contribution':
      return [mut.payload.override.project_id];
    case 'create_idea':
      return [mut.payload.idea.channel_id];
    case 'send_message': {
      const refs: string[] = [];
      if (mut.payload.message.channel_id) refs.push(mut.payload.message.channel_id);
      if (mut.payload.message.idea_id) refs.push(mut.payload.message.idea_id);
      if (mut.payload.message.reply_to_id) refs.push(mut.payload.message.reply_to_id);
      return refs;
    }
    default:
      return [];
  }
}

interface RemoteMutationResult {
  status: 'ok' | 'transient' | 'permanent';
  errorMessage?: string;
}

function isInsertMutation(type: OutboxMutationType): boolean {
  return (
    type === 'create_task' ||
    type === 'create_project' ||
    type === 'create_idea' ||
    type === 'create_channel' ||
    type === 'send_message'
  );
}

async function executeRemoteMutation(mut: OutboxMutation): Promise<RemoteMutationResult> {
  if (!isSupabaseConfigured || !supabase) {
    return { status: 'ok' };
  }

  const client = supabase;

  const runWrite = async (): Promise<{ error: unknown }> => {
    switch (mut.type) {
      case 'upsert_profile': {
        return client.from('profiles').update(mut.payload.updates).eq('id', mut.payload.id);
      }
      case 'toggle_task': {
        return client
          .from('project_tasks')
          .update({
            is_done: mut.payload.is_done,
            completed_at: mut.payload.completed_at,
            ...(mut.payload.assigned_to !== undefined
              ? { assigned_to: mut.payload.assigned_to }
              : {}),
          })
          .eq('id', mut.payload.id);
      }
      case 'create_task': {
        return client.from('project_tasks').insert(mut.payload.task);
      }
      case 'verify_task': {
        return client.rpc('admin_verify_task', {
          target_task_id: mut.payload.id,
          verified: mut.payload.verified_by_admin,
        });
      }
      case 'update_project_task': {
        return client
          .from('project_tasks')
          .update(mut.payload.updates)
          .eq('id', mut.payload.id);
      }
      case 'delete_project_task': {
        return client.from('project_tasks').delete().eq('id', mut.payload.id);
      }
      case 'create_project': {
        return client.from('projects').insert(mut.payload.project);
      }
      case 'review_project_proposal': {
        return client.rpc('review_project_proposal', {
          p_project_id: mut.payload.project_id,
          p_decision: mut.payload.decision,
          p_is_public: mut.payload.is_public ?? true,
        });
      }
      case 'update_project': {
        return client
          .from('projects')
          .update(mut.payload.updates)
          .eq('id', mut.payload.id);
      }
      case 'delete_project': {
        return client.from('projects').delete().eq('id', mut.payload.id);
      }
      case 'update_project_status': {
        return client
          .from('projects')
          .update({ status: mut.payload.status, updated_at: mut.payload.updated_at })
          .eq('id', mut.payload.id);
      }
      case 'create_idea': {
        return client.from('ideas').insert(mut.payload.idea);
      }
      case 'toggle_upvote': {
        return client
          .from('ideas')
          .update({ upvotes: mut.payload.upvotes })
          .eq('id', mut.payload.id);
      }
      case 'promote_idea': {
        return client
          .from('ideas')
          .update({ status: 'promoted', promoted_project_id: mut.payload.promoted_project_id })
          .eq('id', mut.payload.id);
      }
      case 'delete_idea': {
        return client.from('ideas').delete().eq('id', mut.payload.id);
      }
      case 'create_channel': {
        const ch = mut.payload.channel;
        const primaryPayload: Record<string, unknown> = {
          id: ch.id,
          slug: ch.slug,
          name: ch.name,
          description: ch.description,
          created_by: ch.created_by ?? null,
          created_at: ch.created_at,
        };
        if (ch.is_default !== undefined) {
          primaryPayload.is_default = ch.is_default;
        }
        const res = await client.from('idea_channels').insert(primaryPayload);
        if (res.error && classifySupabaseError(res.error).kind === 'missing_column') {
          const fallbackPayload = {
            id: ch.id,
            slug: ch.slug,
            name: ch.name,
            description: ch.description,
            created_by: ch.created_by ?? null,
            created_at: ch.created_at,
          };
          return client.from('idea_channels').insert(fallbackPayload);
        }
        return res;
      }
      case 'update_channel': {
        const { id, name, description } = mut.payload;
        return client
          .from('idea_channels')
          .update({ name, description })
          .eq('id', id);
      }
      case 'delete_channel': {
        return client
          .from('idea_channels')
          .delete()
          .eq('id', mut.payload.id);
      }
      case 'send_message': {
        const msg = mut.payload.message;
        const basePayload: Record<string, unknown> = {
          id: msg.id,
          channel_id: msg.channel_id,
          idea_id: msg.idea_id ?? null,
          author_id: msg.author_id,
          content: msg.content,
          created_at: msg.created_at,
        };
        const fullPayload: Record<string, unknown> = { ...basePayload };
        if (msg.recipient_id) fullPayload.recipient_id = msg.recipient_id;
        if (msg.reply_to_id) fullPayload.reply_to_id = msg.reply_to_id;
        if (msg.reactions && Object.keys(msg.reactions).length > 0) {
          fullPayload.reactions = msg.reactions;
        }
        if (msg.edited_at) fullPayload.edited_at = msg.edited_at;

        const res = await client.from('chat_messages').insert(fullPayload);
        if (res.error && classifySupabaseError(res.error).kind === 'missing_column') {
          if (msg.channel_id != null) {
            return client.from('chat_messages').insert(basePayload);
          }
          return {
            error: {
              code: '42501',
              message: 'Direct Messages require migration 002_vantage_ux_upgrade.sql.',
            },
          };
        }
        return res;
      }
      case 'toggle_reaction': {
        const res = await client
          .from('chat_messages')
          .update({ reactions: mut.payload.reactions })
          .eq('id', mut.payload.id);
        if (res.error && classifySupabaseError(res.error).kind === 'missing_column') {
          return {
            error: {
              code: '42501',
              message: 'Message reactions require migration 002_vantage_ux_upgrade.sql.',
            },
          };
        }
        return res;
      }
      case 'admin_member_status': {
        return client.rpc('admin_set_member_status', {
          target_user_id: mut.payload.id,
          new_status: mut.payload.status,
          p_reason: mut.payload.reason ?? '',
        });
      }
      case 'admin_member_role': {
        return client.rpc('admin_set_member_role', {
          target_user_id: mut.payload.id,
          new_role: mut.payload.global_role,
          p_reason: mut.payload.reason ?? '',
        });
      }
      case 'set_project_member_role': {
        return client.rpc('set_project_member_role', {
          p_project_id: mut.payload.project_id,
          p_profile_id: mut.payload.profile_id,
          p_role: mut.payload.role,
        });
      }
      case 'remove_project_member': {
        return client.rpc('remove_project_member', {
          p_project_id: mut.payload.project_id,
          p_profile_id: mut.payload.profile_id,
        });
      }
      case 'request_project_join': {
        const req = mut.payload.request;
        return client.from('project_join_requests').upsert(
          {
            id: req.id,
            project_id: req.project_id,
            profile_id: req.profile_id,
            status: 'pending',
            note: req.note ?? '',
            created_at: req.created_at,
            updated_at: req.updated_at,
          },
          { onConflict: 'project_id,profile_id' }
        );
      }
      case 'review_project_join': {
        return client.rpc('review_project_join_request', {
          p_request_id: mut.payload.request_id,
          p_decision: mut.payload.decision,
        });
      }
      case 'admin_override_contribution': {
        return client.rpc('admin_set_contribution_override', {
          p_project_id: mut.payload.override.project_id,
          p_user_id: mut.payload.override.user_id,
          p_override_pct: mut.payload.override.override_pct,
          p_note: mut.payload.override.note ?? '',
        });
      }
    }
  };

  try {
    const { error } = await runWrite();
    if (!error) {
      return { status: 'ok' };
    }
    const classified = classifySupabaseError(error);
    if (classified.kind === 'duplicate_pk' && isInsertMutation(mut.type)) {
      return { status: 'ok' };
    }
    if (classified.kind === 'transient') {
      return { status: 'transient', errorMessage: classified.message };
    }
    return { status: 'permanent', errorMessage: classified.message };
  } catch (err) {
    const classified = classifySupabaseError(err);
    if (classified.kind === 'transient') {
      return { status: 'transient', errorMessage: classified.message };
    }
    return { status: 'permanent', errorMessage: classified.message };
  }
}

export function useVantageStore() {
  const [snapshot, setSnapshot] = useState<CachedSnapshot>(EMPTY_SNAPSHOT);
  const snapshotRef = useRef<CachedSnapshot>(EMPTY_SNAPSHOT);

  const [session, setSession] = useState<Session | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const currentUserIdRef = useRef<string | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [outboxCount, setOutboxCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [bootLoading, setBootLoading] = useState<boolean>(true);
  const [profileHydrating, setProfileHydrating] = useState<boolean>(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [readTimestamps, setReadTimestamps] = useState<Record<string, string>>({});
  const readTimestampsRef = useRef<Record<string, string>>({});

  const isFlushingRef = useRef<boolean>(false);
  const flushQueuedWhileRunningRef = useRef<boolean>(false);
  const pendingDirectMutationsRef = useRef<number>(0);
  const hasQueuedBehindDirectRef = useRef<boolean>(false);
  const lastMutMsRef = useRef<number>(0);
  const syncTimerRef = useRef<number | null>(null);
  const hadChannelFailureRef = useRef<boolean>(false);

  const loading = bootLoading || profileHydrating;

  const updateCurrentUserId = useCallback((id: string | null) => {
    currentUserIdRef.current = id;
    setCurrentUserId(id);
  }, []);

  const updateSnapshot = useCallback(
    (updater: (prev: CachedSnapshot) => CachedSnapshot): CachedSnapshot => {
      const next = updater(snapshotRef.current);
      snapshotRef.current = next;
      setSnapshot(next);
      void saveSnapshot(next);
      return next;
    },
    []
  );

  const nextMutationTimestamp = useCallback((): string => {
    const ms = Math.max(Date.now(), lastMutMsRef.current + 1);
    lastMutMsRef.current = ms;
    return new Date(ms).toISOString();
  }, []);

  const refreshOutboxCount = useCallback(async () => {
    const items = await getOutboxMutations();
    setOutboxCount(items.length);
  }, []);

  // Load isolated per-user read timestamps whenever currentUserId changes
  useEffect(() => {
    let active = true;
    if (!currentUserId) {
      readTimestampsRef.current = {};
      setReadTimestamps({});
      return;
    }
    void loadReadTimestamps(currentUserId).then((loaded) => {
      if (!active) return;
      readTimestampsRef.current = loaded;
      setReadTimestamps(loaded);
    });
    return () => {
      active = false;
    };
  }, [currentUserId]);

  // Online / Offline listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Fetch all community data from Supabase when online & authenticated
  const fetchRemoteData = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || !navigator.onLine) return;

    const client = supabase;
    try {
      const [
        profilesRes,
        projectsRes,
        projectMembersRes,
        projectJoinRequestsRes,
        tasksRes,
        overridesRes,
        channelsRes,
        ideasRes,
        messagesRes,
      ] = await Promise.all([
        client.from('profiles').select('*').order('created_at', { ascending: true }),
        client.from('projects').select('*').order('created_at', { ascending: false }),
        client.from('project_members').select('*'),
        client.from('project_join_requests').select('*').order('created_at', { ascending: false }),
        client.from('project_tasks').select('*').order('created_at', { ascending: true }),
        client.from('project_contribution_overrides').select('*'),
        client.from('idea_channels').select('*').order('created_at', { ascending: true }),
        client.from('ideas').select('*').order('created_at', { ascending: false }),
        ENABLE_CHAT
          ? client.from('chat_messages').select('*').order('created_at', { ascending: true })
          : Promise.resolve({ data: [], error: null }),
      ]);

      const errors = [
        profilesRes.error,
        projectsRes.error,
        projectMembersRes.error,
        tasksRes.error,
        overridesRes.error,
        channelsRes.error,
        ideasRes.error,
        messagesRes.error,
      ].filter(Boolean);

      if (errors.length > 0) {
        setLastSyncError(classifySupabaseError(errors[0]).message);
      } else {
        setLastSyncError(null);
      }

      const pendingOutbox = await getOutboxMutations();

      updateSnapshot((prev) => {
        const base: CachedSnapshot = {
          profiles:
            !profilesRes.error && profilesRes.data
              ? (profilesRes.data as Profile[])
              : prev.profiles,
          projects:
            !projectsRes.error && projectsRes.data
              ? (projectsRes.data as Project[])
              : prev.projects,
          projectMembers:
            !projectMembersRes.error && projectMembersRes.data
              ? (projectMembersRes.data as ProjectMember[])
              : prev.projectMembers ?? [],
          projectJoinRequests:
            !projectJoinRequestsRes.error && projectJoinRequestsRes.data
              ? (projectJoinRequestsRes.data as ProjectJoinRequest[])
              : prev.projectJoinRequests ?? [],
          tasks:
            !tasksRes.error && tasksRes.data
              ? (tasksRes.data as ProjectTask[])
              : prev.tasks,
          overrides:
            !overridesRes.error && overridesRes.data
              ? (overridesRes.data as ContributionOverride[])
              : prev.overrides,
          channels:
            !channelsRes.error && channelsRes.data
              ? (channelsRes.data as IdeaChannel[]).map(normalizeChannel)
              : prev.channels,
          ideas:
            !ideasRes.error && ideasRes.data ? (ideasRes.data as Idea[]) : prev.ideas,
          messages:
            !messagesRes.error && messagesRes.data
              ? (messagesRes.data as ChatMessage[]).map(normalizeMessage)
              : prev.messages,
        };

        return applyOutboxOverlay(base, pendingOutbox);
      });
    } catch (err) {
      setLastSyncError(classifySupabaseError(err).message);
    }
  }, [updateSnapshot]);

  const ensureUserProfileHydrated = useCallback(
    async (userId: string) => {
      if (!isSupabaseConfigured || !supabase || !navigator.onLine) return;
      await fetchRemoteData();
      if (snapshotRef.current.profiles.some((p) => p.id === userId)) return;

      // Single 400ms retry in case handle_new_user() trigger just committed
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) {
        updateSnapshot((prev) => ({
          ...prev,
          profiles: upsertRow(prev.profiles, data as Profile, sortAscByCreatedAt),
        }));
      }
    },
    [fetchRemoteData, updateSnapshot]
  );

  // Flush IndexedDB offline outbox to Supabase when back online
  const flushOutbox = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || !navigator.onLine) return;
    if (isFlushingRef.current) return;

    const pending = await getOutboxMutations();
    if (pending.length === 0) return;

    isFlushingRef.current = true;
    setIsSyncing(true);

    const failedParentIds = new Set<string>();
    let anySynced = false;
    let firstError: string | null = null;

    try {
      for (const mut of pending) {
        const parentRefs = getReferencedParentIds(mut);
        if (parentRefs.some((id) => failedParentIds.has(id))) {
          const createdId = getCreatedEntityId(mut);
          if (createdId) failedParentIds.add(createdId);
          continue;
        }

        const result = await executeRemoteMutation(mut);

        if (result.status === 'ok') {
          anySynced = true;
          await removeOutboxMutation(mut.id);
          if (mut.type === 'send_message') {
            const msgId = mut.payload.message.id;
            updateSnapshot((prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === msgId ? { ...m, pending_sync: false } : m
              ),
            }));
          }
          continue;
        }

        if (result.status === 'permanent') {
          await removeOutboxMutation(mut.id);
          firstError = firstError ?? result.errorMessage ?? 'Sync rejected by server';
          if (mut.type === 'send_message') {
            const msgId = mut.payload.message.id;
            updateSnapshot((prev) => ({
              ...prev,
              messages: prev.messages.filter((m) => m.id !== msgId),
            }));
          }
          continue;
        }

        // Transient error: keep in outbox with incremented retry_count without blocking unrelated mutations
        const createdId = getCreatedEntityId(mut);
        if (createdId) failedParentIds.add(createdId);
        firstError = firstError ?? result.errorMessage ?? 'Network error; queued for retry';

        await updateOutboxMutation({
          ...mut,
          retry_count: (mut.retry_count ?? 0) + 1,
          last_error: result.errorMessage,
        });

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          break;
        }
      }

      await refreshOutboxCount();
      if (anySynced) {
        await fetchRemoteData();
      }
      if (firstError) {
        setLastSyncError(firstError);
      } else if (anySynced) {
        setLastSyncError(null);
      }
    } finally {
      isFlushingRef.current = false;
      setIsSyncing(false);
      if (flushQueuedWhileRunningRef.current && navigator.onLine) {
        flushQueuedWhileRunningRef.current = false;
        void flushOutbox();
      }
    }
  }, [fetchRemoteData, refreshOutboxCount, updateSnapshot]);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      const cached = await loadSnapshot();
      if (cached) {
        snapshotRef.current = cached;
        setSnapshot(cached);
      }
      return;
    }
    await flushOutbox();
    await fetchRemoteData();
  }, [fetchRemoteData, flushOutbox]);

  // Initial load from IndexedDB + Supabase session/profile hydration gate
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cached = await loadSnapshot();
        if (active && cached) {
          const safeForLive =
            !isSupabaseConfigured || cached.profiles.every((p) => isUuid(p.id));
          if (safeForLive) {
            snapshotRef.current = cached;
            setSnapshot(cached);
          }
        }
        await refreshOutboxCount();

        if (!isSupabaseConfigured || !supabase) {
          return;
        }

        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (!active) return;
        if (sessionError) {
          setAuthError(sessionError.message);
        }

        const initialSession = sessionData.session ?? null;
        setSession(initialSession);

        if (initialSession?.user) {
          updateCurrentUserId(initialSession.user.id);
          const hasCachedUser = snapshotRef.current.profiles.some(
            (p) => p.id === initialSession.user.id
          );
          if (navigator.onLine || !hasCachedUser) {
            await flushOutbox();
            await ensureUserProfileHydrated(initialSession.user.id);
          }
        }
      } finally {
        if (active) setBootLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [ensureUserProfileHydrated, flushOutbox, refreshOutboxCount, updateCurrentUserId]);

  const wasOnlineRef = useRef<boolean>(isOnline);

  useEffect(() => {
    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (!wasOnline && isOnline && currentUserId && isSupabaseConfigured && !bootLoading) {
      void flushOutbox().then(() => fetchRemoteData());
    }
  }, [isOnline, currentUserId, bootLoading, flushOutbox, fetchRemoteData]);

  // Supabase Auth & Incremental 7-Table Realtime Subscriptions
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    const scheduleRemoteSync = () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        void fetchRemoteData();
      }, 1000);
    };

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      const nextUid = nextSession?.user?.id ?? null;
      updateCurrentUserId(nextUid);

      if (nextUid) {
        setAuthError(null);
        const alreadyLoaded = snapshotRef.current.profiles.some((p) => p.id === nextUid);
        if (!alreadyLoaded) {
          setProfileHydrating(true);
          void ensureUserProfileHydrated(nextUid).finally(() => {
            setProfileHydrating(false);
          });
        } else if (navigator.onLine) {
          void flushOutbox().then(() => fetchRemoteData());
        }
      } else {
        setProfileHydrating(false);
        readTimestampsRef.current = {};
        setReadTimestamps({});
      }
    });

    const handleRealtimeChange = (
      table:
        | 'profiles'
        | 'projects'
        | 'project_members'
        | 'project_join_requests'
        | 'project_tasks'
        | 'project_contribution_overrides'
        | 'idea_channels'
        | 'ideas'
        | 'chat_messages',
      payload: RealtimePostgresChangesPayload<Record<string, unknown>>
    ) => {
      const eventType = payload.eventType;
      const oldId = (payload.old as { id?: string } | null)?.id;
      const rawNew =
        payload.new && typeof payload.new === 'object'
          ? (payload.new as Record<string, unknown>)
          : null;
      const hasValidNewCreated =
        rawNew !== null &&
        typeof rawNew.id === 'string' &&
        rawNew.id.length > 0 &&
        typeof rawNew.created_at === 'string' &&
        rawNew.created_at.length > 0;

      if (table === 'profiles') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              profiles: prev.profiles.filter((p) => p.id !== oldId),
            }));
          }
          return;
        }
        if (!hasValidNewCreated) return;
        const incoming = rawNew as unknown as Profile;
        const prevSelf = snapshotRef.current.profiles.find(
          (p) => p.id === currentUserIdRef.current
        );
        updateSnapshot((prev) => ({
          ...prev,
          profiles: upsertRow(prev.profiles, incoming, sortAscByCreatedAt),
        }));
        if (
          incoming.id === currentUserIdRef.current &&
          prevSelf?.status !== 'approved' &&
          incoming.status === 'approved'
        ) {
          scheduleRemoteSync();
        }
        return;
      }

      if (table === 'projects') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              projects: prev.projects.filter((p) => p.id !== oldId),
            }));
          }
          return;
        }
        if (!hasValidNewCreated) return;
        const incoming = rawNew as unknown as Project;
        updateSnapshot((prev) => ({
          ...prev,
          projects: upsertRow(prev.projects, incoming, sortDescByCreatedAt),
        }));
        return;
      }

      if (table === 'project_tasks') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              tasks: prev.tasks.filter((t) => t.id !== oldId),
            }));
          }
          return;
        }
        if (!hasValidNewCreated) return;
        const incoming = rawNew as unknown as ProjectTask;
        updateSnapshot((prev) => ({
          ...prev,
          tasks: upsertRow(prev.tasks, incoming, sortAscByCreatedAt),
        }));
        return;
      }

      if (table === 'project_contribution_overrides') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              overrides: prev.overrides.filter((o) => o.id !== oldId),
            }));
          }
          return;
        }
        if (
          !rawNew ||
          typeof rawNew.id !== 'string' ||
          rawNew.id.length === 0 ||
          typeof rawNew.project_id !== 'string' ||
          typeof rawNew.user_id !== 'string'
        ) {
          return;
        }
        const incoming = rawNew as unknown as ContributionOverride;
        updateSnapshot((prev) => ({
          ...prev,
          overrides: upsertRow(
            prev.overrides,
            incoming,
            undefined,
            (item) =>
              item.project_id === incoming.project_id && item.user_id === incoming.user_id
          ),
        }));
        return;
      }

      if (table === 'idea_channels') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              channels: prev.channels.filter((c) => c.id !== oldId),
            }));
          }
          return;
        }
        if (!hasValidNewCreated) return;
        const incoming = normalizeChannel(rawNew as unknown as IdeaChannel);
        updateSnapshot((prev) => ({
          ...prev,
          channels: upsertRow(prev.channels, incoming, sortAscByCreatedAt),
        }));
        return;
      }

      if (table === 'ideas') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              ideas: prev.ideas.filter((i) => i.id !== oldId),
            }));
          }
          return;
        }
        if (!hasValidNewCreated) return;
        const incoming = rawNew as unknown as Idea;
        updateSnapshot((prev) => ({
          ...prev,
          ideas: upsertRow(prev.ideas, incoming, sortDescByCreatedAt),
        }));
        return;
      }

      if (table === 'chat_messages') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              messages: prev.messages.filter((m) => m.id !== oldId),
            }));
          }
          return;
        }
        if (!hasValidNewCreated) return;
        const incoming = normalizeMessage(rawNew as unknown as ChatMessage);
        updateSnapshot((prev) => ({
          ...prev,
          messages: upsertRow(prev.messages, incoming, sortAscByCreatedAt),
        }));
        return;
      }

      if (table === 'project_members') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              projectMembers: (prev.projectMembers ?? []).filter((pm) => pm.id !== oldId),
            }));
          }
          return;
        }
        if (rawNew && typeof rawNew.id === 'string') {
          const incoming = rawNew as unknown as ProjectMember;
          updateSnapshot((prev) => ({
            ...prev,
            projectMembers: [
              ...(prev.projectMembers ?? []).filter(
                (pm) =>
                  pm.id !== incoming.id &&
                  !(pm.project_id === incoming.project_id && pm.profile_id === incoming.profile_id)
              ),
              incoming,
            ],
          }));
        }
        return;
      }

      if (table === 'project_join_requests') {
        if (eventType === 'DELETE') {
          if (oldId) {
            updateSnapshot((prev) => ({
              ...prev,
              projectJoinRequests: (prev.projectJoinRequests ?? []).filter((r) => r.id !== oldId),
            }));
          }
          return;
        }
        if (rawNew && typeof rawNew.id === 'string') {
          const incoming = rawNew as unknown as ProjectJoinRequest;
          updateSnapshot((prev) => ({
            ...prev,
            projectJoinRequests: [
              incoming,
              ...(prev.projectJoinRequests ?? []).filter(
                (r) =>
                  r.id !== incoming.id &&
                  !(r.project_id === incoming.project_id && r.profile_id === incoming.profile_id)
              ),
            ],
          }));
        }
      }
    };

    const channel = supabase
      .channel('vantage-community-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (payload) =>
        handleRealtimeChange('profiles', payload)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, (payload) =>
        handleRealtimeChange('projects', payload)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_members' }, (payload) =>
        handleRealtimeChange('project_members', payload)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_join_requests' }, (payload) =>
        handleRealtimeChange('project_join_requests', payload)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, (payload) =>
        handleRealtimeChange('project_tasks', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_contribution_overrides' },
        (payload) => handleRealtimeChange('project_contribution_overrides', payload)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'idea_channels' }, (payload) =>
        handleRealtimeChange('idea_channels', payload)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ideas' }, (payload) =>
        handleRealtimeChange('ideas', payload)
      );

    if (ENABLE_CHAT) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, (payload) =>
        handleRealtimeChange('chat_messages', payload)
      );
    }

    channel
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          hadChannelFailureRef.current = true;
        } else if (status === 'SUBSCRIBED' && hadChannelFailureRef.current) {
          hadChannelFailureRef.current = false;
          scheduleRemoteSync();
        }
      });

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      authSub.subscription.unsubscribe();
      void supabase?.removeChannel(channel);
    };
  }, [
    ensureUserProfileHydrated,
    fetchRemoteData,
    flushOutbox,
    updateCurrentUserId,
    updateSnapshot,
  ]);

  const currentUser = useMemo(
    () => snapshot.profiles.find((p) => p.id === currentUserId) ?? null,
    [snapshot.profiles, currentUserId]
  );

  const isAdmin = useMemo(
    () =>
      Boolean(currentUser?.is_admin) ||
      currentUser?.email?.toLowerCase() === ADMIN_EMAIL,
    [currentUser]
  );

  const isSteward = useMemo(
    () =>
      !isAdmin &&
      currentUser?.status === 'approved' &&
      currentUser?.global_role === 'steward',
    [isAdmin, currentUser]
  );

  const canModerate = isAdmin || isSteward;

  const dispatchMutation = useCallback(
    async <K extends OutboxMutationType>(type: K, payload: OutboxPayloadMap[K]) => {
      if (!isSupabaseConfigured || !supabase) return;

      const mutation = {
        id: createUuid(),
        type,
        payload,
        created_at: nextMutationTimestamp(),
      } as OutboxMutation;

      if (navigator.onLine) {
        const pending = await getOutboxMutations();
        if (
          isFlushingRef.current ||
          pendingDirectMutationsRef.current > 0 ||
          pending.length > 0
        ) {
          await queueOutboxMutation(mutation);
          await refreshOutboxCount();
          if (pendingDirectMutationsRef.current > 0) {
            hasQueuedBehindDirectRef.current = true;
          } else if (isFlushingRef.current) {
            flushQueuedWhileRunningRef.current = true;
          } else {
            void flushOutbox();
          }
          return;
        }

        pendingDirectMutationsRef.current += 1;
        try {
          const result = await executeRemoteMutation(mutation);
          if (result.status === 'ok') {
            setLastSyncError(null);
            if (mutation.type === 'send_message') {
              const msgId = mutation.payload.message.id;
              updateSnapshot((prev) => ({
                ...prev,
                messages: prev.messages.map((m) =>
                  m.id === msgId ? { ...m, pending_sync: false } : m
                ),
              }));
            }
            return;
          }

          if (result.status === 'permanent') {
            setLastSyncError(result.errorMessage ?? 'Sync rejected by server');
            if (mutation.type === 'send_message') {
              const msgId = mutation.payload.message.id;
              updateSnapshot((prev) => ({
                ...prev,
                messages: prev.messages.filter((m) => m.id !== msgId),
              }));
            }
            return;
          }

          setLastSyncError(result.errorMessage ?? 'Queued offline for retry');
          if (mutation.type === 'send_message') {
            const msgId = mutation.payload.message.id;
            updateSnapshot((prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === msgId ? { ...m, pending_sync: true } : m
              ),
            }));
          }
          await queueOutboxMutation({
            ...mutation,
            retry_count: 1,
            last_error: result.errorMessage,
          });
          await refreshOutboxCount();
          return;
        } finally {
          pendingDirectMutationsRef.current = Math.max(
            0,
            pendingDirectMutationsRef.current - 1
          );
          if (
            pendingDirectMutationsRef.current === 0 &&
            hasQueuedBehindDirectRef.current &&
            navigator.onLine
          ) {
            hasQueuedBehindDirectRef.current = false;
            void flushOutbox();
          }
        }
      }

      await queueOutboxMutation(mutation);
      await refreshOutboxCount();
    },
    [flushOutbox, nextMutationTimestamp, refreshOutboxCount, updateSnapshot]
  );

  // Auth Actions (Production Google OAuth only)
  const signInWithGoogle = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthError('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.');
      return;
    }
    setAuthError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setAuthError(error.message);
    }
  }, []);

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
      await clearAccountLocalData();
    }
    setSession(null);
    updateCurrentUserId(null);
    readTimestampsRef.current = {};
    setReadTimestamps({});
  }, [updateCurrentUserId]);

  // Profile Actions
  const updateMyProfile = useCallback(
    async (updates: Partial<Profile>) => {
      const uid = currentUserIdRef.current;
      if (!uid) return;
      const stamped = { ...updates, updated_at: new Date().toISOString() };
      const nextSnap: CachedSnapshot = {
        ...snapshotRef.current,
        profiles: snapshotRef.current.profiles.map((p) =>
          p.id === uid ? { ...p, ...stamped } : p
        ),
      };
      snapshotRef.current = nextSnap;
      await saveSnapshot(nextSnap);
      setSnapshot(nextSnap);

      await dispatchMutation('upsert_profile', { id: uid, updates: stamped });
    },
    [updateSnapshot, dispatchMutation]
  );

  // Project & Checklist Actions
  const createProject = useCallback(
    async (input: {
      title: string;
      tagline: string;
      description: string;
      is_public?: boolean;
      live_url?: string;
      repo_url?: string;
      tech_stack: string[];
    }) => {
      const uid = currentUserIdRef.current;
      if (!uid) return null;
      const now = new Date().toISOString();
      const isApprovedImmediately = canModerate;
      const project: Project = {
        id: createUuid(),
        title: input.title,
        tagline: input.tagline,
        description: input.description,
        status: 'in_progress',
        approval_status: isApprovedImmediately ? 'approved' : 'pending',
        is_public: input.is_public ?? true,
        live_url: input.live_url ?? '',
        repo_url: input.repo_url ?? '',
        tech_stack: input.tech_stack,
        lead_id: uid,
        created_by: uid,
        created_at: now,
        updated_at: now,
      };
      updateSnapshot((prev) => {
        const nextMembers = prev.projectMembers ?? [];
        const withCreator =
          isApprovedImmediately &&
          !nextMembers.some((pm) => pm.project_id === project.id && pm.profile_id === uid)
            ? [
                ...nextMembers,
                {
                  id: `pm-${project.id}-${uid}`,
                  project_id: project.id,
                  profile_id: uid,
                  role: 'project_lead' as const,
                  joined_at: now,
                },
              ]
            : nextMembers;
        return {
          ...prev,
          projects: [project, ...prev.projects],
          projectMembers: withCreator,
        };
      });

      await dispatchMutation('create_project', { project });
      return project;
    },
    [canModerate, updateSnapshot, dispatchMutation]
  );

  const reviewProjectProposal = useCallback(
    async (
      projectId: string,
      decision: 'approved' | 'rejected',
      isPublic = true
    ) => {
      if (!canModerate) return;
      const targetProj = snapshotRef.current.projects.find((p) => p.id === projectId);
      if (!targetProj) return;
      const now = new Date().toISOString();

      updateSnapshot((prev) => {
        const nextProjects = prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                approval_status: decision,
                ...(decision === 'approved' ? { is_public: isPublic } : {}),
                updated_at: now,
              }
            : p
        );
        let nextMembers = prev.projectMembers ?? [];
        if (decision === 'approved' && targetProj.created_by) {
          const exists = nextMembers.some(
            (pm) => pm.project_id === projectId && pm.profile_id === targetProj.created_by
          );
          nextMembers = exists
            ? nextMembers.map((pm) =>
                pm.project_id === projectId && pm.profile_id === targetProj.created_by
                  ? { ...pm, role: 'project_lead' as const }
                  : pm
              )
            : [
                ...nextMembers,
                {
                  id: `pm-${projectId}-${targetProj.created_by}`,
                  project_id: projectId,
                  profile_id: targetProj.created_by,
                  role: 'project_lead' as const,
                  joined_at: now,
                },
              ];
        }
        return {
          ...prev,
          projects: nextProjects,
          projectMembers: nextMembers,
        };
      });

      await dispatchMutation('review_project_proposal', {
        project_id: projectId,
        decision,
        is_public: isPublic,
      });
    },
    [canModerate, updateSnapshot, dispatchMutation]
  );

  const updateProjectStatus = useCallback(
    async (projectId: string, status: ProjectStatus) => {
      if (!isAdmin) return;
      if (!snapshotRef.current.projects.some((p) => p.id === projectId)) return;
      const updated_at = new Date().toISOString();
      updateSnapshot((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, status, updated_at } : p
        ),
      }));

      await dispatchMutation('update_project_status', {
        id: projectId,
        status,
        updated_at,
      });
    },
    [isAdmin, updateSnapshot, dispatchMutation]
  );

  const updateProject = useCallback(
    async (
      projectId: string,
      updates: {
        title?: string;
        tagline?: string;
        description?: string;
        status?: ProjectStatus;
        is_public?: boolean;
        live_url?: string;
        repo_url?: string;
        demo_url?: string;
        tech_stack?: string[];
      }
    ): Promise<boolean> => {
      if (!isAdmin) return false;
      if (!snapshotRef.current.projects.some((p) => p.id === projectId)) return false;
      const updated_at = new Date().toISOString();
      const sanitized = {
        ...(updates.title !== undefined ? { title: updates.title.trim() } : {}),
        ...(updates.tagline !== undefined ? { tagline: updates.tagline.trim() } : {}),
        ...(updates.description !== undefined ? { description: updates.description.trim() } : {}),
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.is_public !== undefined ? { is_public: updates.is_public } : {}),
        ...(updates.live_url !== undefined ? { live_url: updates.live_url.trim() } : {}),
        ...(updates.repo_url !== undefined ? { repo_url: updates.repo_url.trim() } : {}),
        ...(updates.demo_url !== undefined ? { demo_url: updates.demo_url.trim() } : {}),
        ...(updates.tech_stack !== undefined ? { tech_stack: updates.tech_stack } : {}),
        updated_at,
      };
      if (sanitized.title !== undefined && !sanitized.title) return false;

      updateSnapshot((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, ...sanitized } : p
        ),
      }));

      await dispatchMutation('update_project', { id: projectId, updates: sanitized });
      return true;
    },
    [isAdmin, updateSnapshot, dispatchMutation]
  );

  const deleteProject = useCallback(
    async (projectId: string): Promise<boolean> => {
      if (!isAdmin) return false;
      if (!snapshotRef.current.projects.some((p) => p.id === projectId)) return false;

      updateSnapshot((prev) => ({
        ...prev,
        projects: prev.projects.filter((p) => p.id !== projectId),
        tasks: prev.tasks.filter((t) => t.project_id !== projectId),
        overrides: prev.overrides.filter((o) => o.project_id !== projectId),
      }));

      await dispatchMutation('delete_project', { id: projectId });
      return true;
    },
    [isAdmin, updateSnapshot, dispatchMutation]
  );

  const addProjectTask = useCallback(
    async (input: {
      project_id: string;
      phase: TaskPhase;
      title: string;
      weight: 1 | 2 | 3 | 4 | 5;
      role_type: TaskRoleType;
      assigned_to: string | null;
      is_launch_critical: boolean;
    }) => {
      const safeWeight = Math.min(
        5,
        Math.max(1, Number.isFinite(input.weight) ? Math.round(input.weight) : 1)
      ) as 1 | 2 | 3 | 4 | 5;

      const task: ProjectTask = {
        id: createUuid(),
        ...input,
        weight: safeWeight,
        is_done: false,
        verified_by_admin: false,
        created_at: new Date().toISOString(),
      };
      updateSnapshot((prev) => ({
        ...prev,
        tasks: [...prev.tasks, task],
      }));

      await dispatchMutation('create_task', { task });
    },
    [updateSnapshot, dispatchMutation]
  );

  const toggleProjectTask = useCallback(
    async (taskId: string) => {
      const target = snapshotRef.current.tasks.find((t) => t.id === taskId);
      if (!target) return;
      const uid = currentUserIdRef.current;
      const is_done = !target.is_done;
      const completed_at = is_done ? new Date().toISOString() : null;
      const assigned_to =
        is_done && !target.assigned_to && uid ? uid : target.assigned_to;

      updateSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId ? { ...t, is_done, completed_at, assigned_to } : t
        ),
      }));

      await dispatchMutation('toggle_task', {
        id: taskId,
        is_done,
        completed_at,
        ...(is_done && !target.assigned_to && uid ? { assigned_to: uid } : {}),
      });
    },
    [updateSnapshot, dispatchMutation]
  );

  const isLeadForProject = useCallback(
    (projectId: string) => {
      if (isAdmin) return true;
      const uid = currentUserIdRef.current;
      if (!uid) return false;
      return (snapshotRef.current.projectMembers ?? []).some(
        (pm) => pm.project_id === projectId && pm.profile_id === uid && pm.role === 'project_lead'
      );
    },
    [isAdmin]
  );

  const verifyProjectTask = useCallback(
    async (taskId: string) => {
      const target = snapshotRef.current.tasks.find((t) => t.id === taskId);
      if (!target || !isLeadForProject(target.project_id)) return;
      const verified_by_admin = !target.verified_by_admin;
      updateSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId ? { ...t, verified_by_admin } : t
        ),
      }));

      await dispatchMutation('verify_task', { id: taskId, verified_by_admin });
    },
    [isLeadForProject, updateSnapshot, dispatchMutation]
  );

  const updateProjectTask = useCallback(
    async (taskId: string, updates: ProjectTaskUpdate) => {
      const target = snapshotRef.current.tasks.find((t) => t.id === taskId);
      if (!target || !isLeadForProject(target.project_id)) return;
      const sanitized: ProjectTaskUpdate = { ...updates };
      if (sanitized.weight !== undefined) {
        sanitized.weight = Math.min(
          5,
          Math.max(1, Number.isFinite(sanitized.weight) ? Math.round(sanitized.weight) : 1)
        ) as 1 | 2 | 3 | 4 | 5;
      }

      updateSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, ...sanitized } : t)),
      }));

      await dispatchMutation('update_project_task', { id: taskId, updates: sanitized });
    },
    [isLeadForProject, updateSnapshot, dispatchMutation]
  );

  const deleteProjectTask = useCallback(
    async (taskId: string) => {
      const target = snapshotRef.current.tasks.find((t) => t.id === taskId);
      if (!target || !isLeadForProject(target.project_id)) return;
      updateSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
      }));

      await dispatchMutation('delete_project_task', { id: taskId });
    },
    [isLeadForProject, updateSnapshot, dispatchMutation]
  );

  // Admin Contribution Override
  const setContributionOverride = useCallback(
    async (projectId: string, userId: string, overridePct: number, note: string) => {
      const uid = currentUserIdRef.current;
      if (!isAdmin || !uid) return;
      const clampedPct = Number.isFinite(overridePct)
        ? Math.round(Math.min(100, Math.max(0, overridePct)) * 10) / 10
        : 0;

      const override: ContributionOverride = {
        id: createUuid(),
        project_id: projectId,
        user_id: userId,
        override_pct: clampedPct,
        note,
        updated_by: uid,
        updated_at: new Date().toISOString(),
      };

      updateSnapshot((prev) => {
        const existingIdx = prev.overrides.findIndex(
          (o) => o.project_id === projectId && o.user_id === userId
        );
        const nextOverrides =
          existingIdx >= 0
            ? prev.overrides.map((o, i) => (i === existingIdx ? override : o))
            : [...prev.overrides, override];
        return { ...prev, overrides: nextOverrides };
      });

      await dispatchMutation('admin_override_contribution', { override });
    },
    [isAdmin, updateSnapshot, dispatchMutation]
  );

  // Ideas, Channels & Chat
  const createIdea = useCallback(
    async (input: {
      channel_id: string;
      title: string;
      problem: string;
      solution: string;
      tech_stack: string[];
    }) => {
      const uid = currentUserIdRef.current;
      const channelId = input.channel_id || snapshotRef.current.channels[0]?.id || '';
      if (!uid || !channelId) {
        if (uid && !channelId) {
          setLastSyncError('No channel available for this idea yet. Please wait a moment and try again.');
        }
        return;
      }
      const idea: Idea = {
        id: createUuid(),
        channel_id: channelId,
        author_id: uid,
        title: input.title,
        problem: input.problem,
        solution: input.solution,
        tech_stack: input.tech_stack,
        upvotes: [uid],
        status: 'brainstorming',
        created_at: new Date().toISOString(),
      };
      updateSnapshot((prev) => ({
        ...prev,
        ideas: [idea, ...prev.ideas],
      }));

      await dispatchMutation('create_idea', { idea });
    },
    [updateSnapshot, dispatchMutation]
  );

  const toggleIdeaUpvote = useCallback(
    async (ideaId: string) => {
      const uid = currentUserIdRef.current;
      if (!uid) return;
      const target = snapshotRef.current.ideas.find((i) => i.id === ideaId);
      if (!target) return;
      const hasVoted = target.upvotes.includes(uid);
      const upvotes = hasVoted
        ? target.upvotes.filter((id) => id !== uid)
        : [...target.upvotes, uid];

      updateSnapshot((prev) => ({
        ...prev,
        ideas: prev.ideas.map((i) => (i.id === ideaId ? { ...i, upvotes } : i)),
      }));

      await dispatchMutation('toggle_upvote', { id: ideaId, upvotes });
    },
    [updateSnapshot, dispatchMutation]
  );

  const deleteIdea = useCallback(
    async (ideaId: string): Promise<boolean> => {
      if (!isAdmin) return false;
      if (!snapshotRef.current.ideas.some((i) => i.id === ideaId)) return false;

      updateSnapshot((prev) => ({
        ...prev,
        ideas: prev.ideas.filter((i) => i.id !== ideaId),
      }));

      await dispatchMutation('delete_idea', { id: ideaId });
      return true;
    },
    [isAdmin, updateSnapshot, dispatchMutation]
  );

  const promoteIdeaToProject = useCallback(
    async (idea: Idea) => {
      const proj = await createProject({
        title: idea.title,
        tagline: idea.problem,
        description: idea.solution,
        tech_stack: idea.tech_stack,
      });
      if (!proj) return;

      updateSnapshot((prev) => ({
        ...prev,
        ideas: prev.ideas.map((i) =>
          i.id === idea.id
            ? { ...i, status: 'promoted' as const, promoted_project_id: proj.id }
            : i
        ),
      }));

      await dispatchMutation('promote_idea', {
        id: idea.id,
        promoted_project_id: proj.id,
      });
    },
    [createProject, updateSnapshot, dispatchMutation]
  );

  const createChannel = useCallback(
    async (input: { name: string; description: string }): Promise<IdeaChannel | null> => {
      const uid = currentUserIdRef.current;
      const trimmedName = input.name.trim();
      if (!uid || !trimmedName) return null;

      const actor = snapshotRef.current.profiles.find((p) => p.id === uid) ?? null;
      const quota = getRemainingDailyChannels(snapshotRef.current.channels, actor);
      if (quota.remaining <= 0) {
        setLastSyncError('Daily limit reached: Builders can create at most 2 channels per 24 hours.');
        return null;
      }

      const baseSlug =
        trimmedName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'channel';

      let slug = baseSlug;
      let suffix = 2;
      while (snapshotRef.current.channels.some((c) => c.slug === slug)) {
        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }

      const channel: IdeaChannel = {
        id: createUuid(),
        slug,
        name: trimmedName,
        description: input.description.trim(),
        created_by: uid,
        is_default: false,
        created_at: new Date().toISOString(),
      };

      updateSnapshot((prev) => ({
        ...prev,
        channels: [...prev.channels, channel],
      }));

      await dispatchMutation('create_channel', { channel });
      return channel;
    },
    [updateSnapshot, dispatchMutation]
  );

  const updateChannel = useCallback(
    async (id: string, input: { name: string; description: string }): Promise<boolean> => {
      const uid = currentUserIdRef.current;
      const actor = snapshotRef.current.profiles.find((p) => p.id === uid) ?? null;
      const trimmedName = input.name.trim();
      if (!uid || !trimmedName || !canManageChannels(actor)) return false;

      const trimmedDesc = input.description.trim();
      updateSnapshot((prev) => ({
        ...prev,
        channels: prev.channels.map((ch) =>
          ch.id === id ? { ...ch, name: trimmedName, description: trimmedDesc } : ch
        ),
      }));

      await dispatchMutation('update_channel', {
        id,
        name: trimmedName,
        description: trimmedDesc,
      });
      return true;
    },
    [updateSnapshot, dispatchMutation]
  );

  const deleteChannel = useCallback(
    async (id: string): Promise<boolean> => {
      const uid = currentUserIdRef.current;
      const actor = snapshotRef.current.profiles.find((p) => p.id === uid) ?? null;
      if (!uid || !canManageChannels(actor)) return false;

      updateSnapshot((prev) => ({
        ...prev,
        channels: prev.channels.filter((ch) => ch.id !== id),
        messages: prev.messages.filter((m) => m.channel_id !== id),
        ideas: prev.ideas.filter((i) => i.channel_id !== id),
      }));

      await dispatchMutation('delete_channel', { id });
      return true;
    },
    [updateSnapshot, dispatchMutation]
  );

  const sendChatMessageImpl = useCallback(
    async (
      channelIdOrInput: string | SendChatMessageInput,
      contentArg?: string,
      ideaIdArg?: string | null
    ) => {
      const uid = currentUserIdRef.current;
      if (!uid) return;

      const normalized: SendChatMessageInput =
        typeof channelIdOrInput === 'string'
          ? {
              channelId: channelIdOrInput,
              content: contentArg ?? '',
              ideaId: ideaIdArg ?? null,
            }
          : channelIdOrInput;

      const trimmedContent = normalized.content.trim();
      if (!trimmedContent) return;

      const recipientId = normalized.recipientId ?? null;
      const channelId = recipientId ? null : (normalized.channelId ?? null);
      if (!channelId && !recipientId) return;

      const msg: ChatMessage = {
        id: createUuid(),
        channel_id: channelId,
        idea_id: channelId ? (normalized.ideaId ?? null) : null,
        author_id: uid,
        recipient_id: recipientId,
        reply_to_id: normalized.replyToId ?? null,
        reactions: {},
        content: trimmedContent,
        edited_at: null,
        created_at: new Date().toISOString(),
        pending_sync: isSupabaseConfigured,
      };

      updateSnapshot((prev) => ({
        ...prev,
        messages: [...prev.messages, msg],
      }));

      const cleanMsg: ChatMessage = { ...msg };
      delete cleanMsg.pending_sync;

      await dispatchMutation('send_message', { message: cleanMsg });
    },
    [updateSnapshot, dispatchMutation]
  );

  const sendChatMessage = sendChatMessageImpl as SendChatMessageFn;

  const toggleMessageReaction = useCallback(
    async (messageId: string, emoji: string) => {
      const uid = currentUserIdRef.current;
      const cleanEmoji = emoji.trim();
      if (!uid || !cleanEmoji || cleanEmoji === '__proto__') return;

      const target = snapshotRef.current.messages.find((m) => m.id === messageId);
      if (!target) return;

      const nextReactions = sanitizeReactions(target.reactions);
      const existingUsers =
        hasOwnKey(nextReactions, cleanEmoji) && Array.isArray(nextReactions[cleanEmoji])
          ? nextReactions[cleanEmoji]
          : [];
      if (existingUsers.includes(uid)) {
        const filtered = existingUsers.filter((id) => id !== uid);
        if (filtered.length > 0) {
          nextReactions[cleanEmoji] = filtered;
        } else {
          delete nextReactions[cleanEmoji];
        }
      } else {
        nextReactions[cleanEmoji] = [...existingUsers, uid];
      }

      updateSnapshot((prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === messageId ? { ...m, reactions: nextReactions } : m
        ),
      }));

      await dispatchMutation('toggle_reaction', {
        id: messageId,
        emoji: cleanEmoji,
        user_id: uid,
        reactions: nextReactions,
      });
    },
    [updateSnapshot, dispatchMutation]
  );

  const markRoomRead = useCallback((roomKey: string, explicitTimestamp?: string) => {
    const uid = currentUserIdRef.current;
    if (!uid || !roomKey) return;

    let latestRoomMsgTs = '';
    if (roomKey.startsWith('channel:')) {
      const channelId = roomKey.slice('channel:'.length);
      for (const m of snapshotRef.current.messages) {
        if (m.channel_id === channelId && m.created_at > latestRoomMsgTs) {
          latestRoomMsgTs = m.created_at;
        }
      }
    } else if (roomKey.startsWith('dm:')) {
      const peerId = roomKey.slice('dm:'.length);
      for (const m of snapshotRef.current.messages) {
        const isDmPair =
          m.channel_id === null &&
          ((m.author_id === uid && m.recipient_id === peerId) ||
            (m.author_id === peerId && m.recipient_id === uid));
        if (isDmPair && m.created_at > latestRoomMsgTs) {
          latestRoomMsgTs = m.created_at;
        }
      }
    }

    const nowIso = new Date().toISOString();
    let nextTs = nowIso;
    if (latestRoomMsgTs > nextTs) nextTs = latestRoomMsgTs;
    if (explicitTimestamp && explicitTimestamp > nextTs) nextTs = explicitTimestamp;

    const existing = readTimestampsRef.current[roomKey];
    if (existing && existing >= nextTs) return;

    const updated = { ...readTimestampsRef.current, [roomKey]: nextTs };
    readTimestampsRef.current = updated;
    setReadTimestamps(updated);
    void saveRoomReadTimestamp(uid, roomKey, nextTs);
  }, []);

  // Single-Admin Gatekeeper Actions (vantage6174@gmail.com + Stewards for pending approvals)
  const setMemberStatus = useCallback(
    async (memberId: string, status: MemberStatus, reason?: string) => {
      if (!canModerate) return;
      if (!isAdmin && (status === 'removed' || status === 'pending')) return;
      const updated_at = new Date().toISOString();
      updateSnapshot((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === memberId ? { ...p, status, updated_at } : p
        ),
      }));

      await dispatchMutation('admin_member_status', { id: memberId, status, reason });
    },
    [canModerate, isAdmin, updateSnapshot, dispatchMutation]
  );

  const setMemberRole = useCallback(
    async (memberId: string, globalRole: GlobalRole, reason?: string) => {
      if (!isAdmin) return;
      const updated_at = new Date().toISOString();
      updateSnapshot((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === memberId ? { ...p, global_role: globalRole, updated_at } : p
        ),
      }));

      await dispatchMutation('admin_member_role', {
        id: memberId,
        global_role: globalRole,
        reason,
      });
    },
    [isAdmin, updateSnapshot, dispatchMutation]
  );

  const setProjectMemberRole = useCallback(
    async (projectId: string, profileId: string, role: ProjectMemberRole) => {
      const now = new Date().toISOString();
      updateSnapshot((prev) => {
        const list = prev.projectMembers ?? [];
        const exists = list.some(
          (pm) => pm.project_id === projectId && pm.profile_id === profileId
        );
        const nextList: ProjectMember[] = exists
          ? list.map((pm) =>
              pm.project_id === projectId && pm.profile_id === profileId
                ? { ...pm, role }
                : pm
            )
          : [
              ...list,
              {
                id: `pm-${projectId}-${profileId}`,
                project_id: projectId,
                profile_id: profileId,
                role,
                joined_at: now,
              },
            ];
        return { ...prev, projectMembers: nextList };
      });

      await dispatchMutation('set_project_member_role', {
        project_id: projectId,
        profile_id: profileId,
        role,
      });
    },
    [updateSnapshot, dispatchMutation]
  );

  const removeProjectMember = useCallback(
    async (projectId: string, profileId: string) => {
      updateSnapshot((prev) => ({
        ...prev,
        projectMembers: (prev.projectMembers ?? []).filter(
          (pm) => !(pm.project_id === projectId && pm.profile_id === profileId)
        ),
      }));
      await dispatchMutation('remove_project_member', {
        project_id: projectId,
        profile_id: profileId,
      });
    },
    [updateSnapshot, dispatchMutation]
  );

  const requestProjectJoin = useCallback(
    async (projectId: string, note = '') => {
      const uid = currentUserIdRef.current;
      if (!uid) return;
      const now = new Date().toISOString();
      const request: ProjectJoinRequest = {
        id: createUuid(),
        project_id: projectId,
        profile_id: uid,
        status: 'pending',
        note: note.trim(),
        created_at: now,
        updated_at: now,
      };
      updateSnapshot((prev) => ({
        ...prev,
        projectJoinRequests: [
          request,
          ...(prev.projectJoinRequests ?? []).filter(
            (r) => !(r.project_id === projectId && r.profile_id === uid)
          ),
        ],
      }));
      await dispatchMutation('request_project_join', { request });
    },
    [updateSnapshot, dispatchMutation]
  );

  const reviewProjectJoinRequest = useCallback(
    async (requestId: string, decision: 'approved' | 'rejected') => {
      const uid = currentUserIdRef.current;
      const now = new Date().toISOString();
      const targetReq = (snapshotRef.current.projectJoinRequests ?? []).find(
        (r) => r.id === requestId
      );
      if (!targetReq) return;

      updateSnapshot((prev) => {
        const nextReqs = (prev.projectJoinRequests ?? []).map((r) =>
          r.id === requestId ? { ...r, status: decision, reviewed_by: uid, updated_at: now } : r
        );
        let nextMembers = prev.projectMembers ?? [];
        if (decision === 'approved') {
          const exists = nextMembers.some(
            (pm) =>
              pm.project_id === targetReq.project_id && pm.profile_id === targetReq.profile_id
          );
          if (!exists) {
            nextMembers = [
              ...nextMembers,
              {
                id: `pm-${targetReq.project_id}-${targetReq.profile_id}`,
                project_id: targetReq.project_id,
                profile_id: targetReq.profile_id,
                role: 'builder',
                joined_at: now,
              },
            ];
          }
        }
        return {
          ...prev,
          projectJoinRequests: nextReqs,
          projectMembers: nextMembers,
        };
      });

      await dispatchMutation('review_project_join', { request_id: requestId, decision });
    },
    [updateSnapshot, dispatchMutation]
  );

  return {
    snapshot,
    session,
    currentUser,
    isAdmin,
    isSteward,
    canModerate,
    isOnline,
    isSyncing,
    syncing: isSyncing,
    outboxCount,
    loading,
    isSupabaseConfigured,
    lastSyncError,
    authError,
    readTimestamps,
    signInWithGoogle,
    signOut,
    refresh,
    updateMyProfile,
    createProject,
    reviewProjectProposal,
    updateProject,
    deleteProject,
    updateProjectStatus,
    addProjectTask,
    createTask: addProjectTask,
    toggleProjectTask,
    toggleTask: toggleProjectTask,
    verifyProjectTask,
    updateProjectTask,
    deleteProjectTask,
    setContributionOverride,
    createIdea,
    deleteIdea,
    toggleIdeaUpvote,
    promoteIdeaToProject,
    createChannel,
    updateChannel,
    deleteChannel,
    sendChatMessage,
    toggleMessageReaction,
    markRoomRead,
    setMemberStatus,
    setMemberRole,
    setProjectMemberRole,
    removeProjectMember,
    requestProjectJoin,
    reviewProjectJoinRequest,
    flushOutbox,
  };
}
