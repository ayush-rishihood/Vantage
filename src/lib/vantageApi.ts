import { supabase } from './supabase';
import { validateAttachmentFile } from './validation';
import type {
  ChatMessage,
  MemberStatus,
  MessageAttachment,
  NotificationItem,
  Profile,
  Project,
} from '../types/vantage';

const ATTACHMENTS_BUCKET = 'vantage-attachments';

/**
 * Typed Supabase data-access layer.
 * All UI components and hooks use these helpers instead of scattering raw queries.
 */
export const vantageApi = {
  async fetchChannelMessagesPage(
    channelId: string,
    opts: { limit?: number; beforeIso?: string } = {}
  ): Promise<ChatMessage[]> {
    if (!supabase) return [];
    const limit = opts.limit ?? 50;
    let query = supabase
      .from('chat_messages')
      .select('*')
      .eq('channel_id', channelId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (opts.beforeIso) {
      query = query.lt('created_at', opts.beforeIso);
    }

    const { data, error } = await query;
    if (error) throw error;
    return ((data as ChatMessage[]) ?? []).reverse();
  },

  async fetchNotifications(userId: string): Promise<NotificationItem[]> {
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(40);
    if (error) return [];
    return (data as NotificationItem[]) ?? [];
  },

  async markNotificationRead(notificationId: string): Promise<void> {
    if (!supabase) return;
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', notificationId);
  },

  async uploadPrivateAttachment(
    userId: string,
    messageId: string,
    file: File
  ): Promise<MessageAttachment> {
    if (!supabase) {
      throw new Error('Supabase Storage is unavailable in Local Preview Mode.');
    }
    const check = validateAttachmentFile(file);
    if (!check.ok) {
      throw new Error(check.error);
    }

    const storagePath = `${userId}/${messageId}/${Date.now()}-${check.data.safeName}`;
    const { error: uploadErr } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .upload(storagePath, file, {
        contentType: check.data.mimeType,
        upsert: false,
      });
    if (uploadErr) throw uploadErr;

    const { data: meta, error: metaErr } = await supabase
      .from('message_attachments')
      .insert({
        message_id: messageId,
        uploader_id: userId,
        storage_path: storagePath,
        original_name: check.data.safeName,
        mime_type: check.data.mimeType,
        size_bytes: check.data.size,
      })
      .select('*')
      .single();

    if (metaErr) throw metaErr;

    const { data: signed } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .createSignedUrl(storagePath, 3600);

    return {
      ...(meta as MessageAttachment),
      signed_url: signed?.signedUrl,
    };
  },

  async getSignedAttachmentUrl(storagePath: string): Promise<string | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .createSignedUrl(storagePath, 3600);
    if (error) return null;
    return data?.signedUrl ?? null;
  },

  async rpcAdminSetMemberStatus(
    targetUserId: string,
    newStatus: MemberStatus
  ): Promise<Profile | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.rpc('admin_set_member_status', {
      target_user_id: targetUserId,
      new_status: newStatus,
    });
    if (error) throw error;
    return (data as Profile) ?? null;
  },

  async rpcAdminVerifyTask(taskId: string, verified: boolean): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.rpc('admin_verify_task', {
      target_task_id: taskId,
      verified,
    });
    if (error) throw error;
  },

  async rpcAdminContributionOverride(
    projectId: string,
    userId: string,
    overridePct: number,
    note: string
  ): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.rpc('admin_set_contribution_override', {
      p_project_id: projectId,
      p_user_id: userId,
      p_override_pct: overridePct,
      p_note: note,
    });
    if (error) throw error;
  },

  async rpcPromoteIdeaToProject(ideaId: string): Promise<Project | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.rpc('promote_idea_to_project', {
      p_idea_id: ideaId,
    });
    if (error) throw error;
    return (data as Project) ?? null;
  },

  async rpcToggleIdeaVote(ideaId: string): Promise<number | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.rpc('toggle_idea_vote', {
      p_idea_id: ideaId,
    });
    if (error) throw error;
    return typeof data === 'number' ? data : null;
  },
};
