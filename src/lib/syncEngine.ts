import type { ConflictRecord, MemberStatus, OutboxMutation } from '../types/vantage';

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
  requiredRole: 'approved' | 'admin'
): boolean {
  if (isAdmin) return true;
  if (requiredRole === 'admin') return false;
  return actorStatus === 'approved';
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
