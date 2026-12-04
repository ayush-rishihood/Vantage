import type {
  ConflictRecord,
  GlobalRole,
  IdeaChannel,
  MemberStatus,
  OutboxMutation,
  ProjectMember,
} from '../types/vantage';

const TRANSIENT_PATTERNS = [
  /network/i,
  /fetch/i,
  /timeout/i,
  /503/,
  /502/,
  /504/,
  /429/,
  /rate limit/i,
  /connection/i,
];

const PERMANENT_PATTERNS = [
  /forbidden/i,
  /permission denied/i,
  /row-level security/i,
  /401/,
  /403/,
  /invalid/i,
  /violates/i,
  /23505/, // unique violation
  /42501/, // insufficient privilege
];

export function classifySyncError(error: unknown): 'transient' | 'permanent' {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (PERMANENT_PATTERNS.some((re) => re.test(msg))) return 'permanent';
  if (TRANSIENT_PATTERNS.some((re) => re.test(msg))) return 'transient';
  return 'transient';
}

export function computeBackoffDelayMs(retryCount: number, jitterSeed = Math.random()): number {
  const base = Math.min(30_000, 1000 * Math.pow(2, Math.max(0, retryCount)));
  const jitter = Math.round(base * 0.25 * jitterSeed);
  return base + jitter;
}

export function detectServerConflict(params: {
  mutation: OutboxMutation;
  serverUpdatedAt?: string | null;
  serverPayload?: Record<string, unknown>;
}): ConflictRecord | null {
  const { mutation, serverUpdatedAt, serverPayload } = params;
  if (!mutation.base_updated_at || !serverUpdatedAt) return null;
  if (serverUpdatedAt <= mutation.base_updated_at) return null;

  if (mutation.type === 'upsert_profile') {
    return {
      id: `conflict-${mutation.id}`,
      mutationId: mutation.id,
      entityType: 'profile',
      entityId: mutation.payload.id,
      fieldSummary: 'Your profile was updated elsewhere while you were offline.',
      localPayload: mutation.payload.updates as Record<string, unknown>,
      serverPayload: serverPayload ?? {},
      createdAt: new Date().toISOString(),
    };
  }

  return null;
}

export function canAccessResource(
  actorStatus: MemberStatus | undefined,
  isAdmin: boolean,
  requiredRole: 'approved' | 'steward' | 'admin',
  globalRole?: GlobalRole
): boolean {
  if (isAdmin || globalRole === 'founder') return true;
  if (actorStatus !== 'approved') return false;
  if (requiredRole === 'admin') return false;
  if (requiredRole === 'steward') return globalRole === 'steward';
  return true;
}

export function canManageProject(
  actorId: string | undefined,
  isFounder: boolean,
  projectId: string,
  projectMembers: ProjectMember[]
): boolean {
  if (isFounder) return true;
  if (!actorId) return false;
  return projectMembers.some(
    (pm) =>
      pm.project_id === projectId &&
      pm.profile_id === actorId &&
      pm.role === 'project_lead'
  );
}

export function getRoleDisplayLabel(role?: GlobalRole, isAdmin?: boolean): string {
  if (isAdmin || role === 'founder') return 'Founder';
  if (role === 'steward') return 'Steward';
  return 'Builder';
}

export const BUILDER_DAILY_CHANNEL_LIMIT = 2;

export function canManageChannels(
  actor?: { status?: MemberStatus; is_admin?: boolean; global_role?: GlobalRole } | null
): boolean {
  if (!actor) return false;
  return canAccessResource(actor.status, Boolean(actor.is_admin), 'steward', actor.global_role);
}

export function getRemainingDailyChannels(
  channels: Pick<IdeaChannel, 'created_by' | 'created_at'>[],
  actor?: { id?: string; status?: MemberStatus; is_admin?: boolean; global_role?: GlobalRole } | null,
  nowMs = Date.now()
): { used: number; limit: number | null; remaining: number } {
  if (!actor || actor.status !== 'approved') {
    return { used: 0, limit: 0, remaining: 0 };
  }
  if (canManageChannels(actor)) {
    return { used: 0, limit: null, remaining: Number.POSITIVE_INFINITY };
  }
  const cutoffMs = nowMs - 24 * 60 * 60 * 1000;
  const used = channels.filter((ch) => {
    if (!actor.id || ch.created_by !== actor.id) return false;
    const createdMs = Date.parse(ch.created_at);
    return Number.isFinite(createdMs) && createdMs >= cutoffMs;
  }).length;
  return {
    used,
    limit: BUILDER_DAILY_CHANNEL_LIMIT,
    remaining: Math.max(0, BUILDER_DAILY_CHANNEL_LIMIT - used),
  };
}

export function deduplicateById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      result.push(item);
    }
  }
  return result;
}
