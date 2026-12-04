import { describe, expect, it } from 'vitest';
import {
  calculateProjectContributions,
  calculateProjectProgress,
} from '../lib/contribution';
import {
  canAccessResource,
  canManageChannels,
  canManageProject,
  classifySyncError,
  computeBackoffDelayMs,
  deduplicateById,
  detectServerConflict,
  getRemainingDailyChannels,
  getRoleDisplayLabel,
} from '../lib/syncEngine';
import {
  MAX_ATTACHMENT_BYTES,
  sanitizeFileName,
  validateAttachmentFile,
  validateChatBody,
  validateProfileUpdate,
} from '../lib/validation';
import type { OutboxMutation } from '../types/vantage';

describe('Vantage11 Sync Engine & Security Boundaries', () => {
  it('classifies transient vs permanent authorization/validation errors', () => {
    expect(classifySyncError(new Error('Network request failed'))).toBe('transient');
    expect(classifySyncError(new Error('503 Service Unavailable'))).toBe('transient');
    expect(classifySyncError(new Error('429 rate limit exceeded'))).toBe('transient');

    expect(classifySyncError(new Error('403 Forbidden: sole admin required'))).toBe('permanent');
    expect(classifySyncError(new Error('new row violates row-level security policy'))).toBe('permanent');
    expect(classifySyncError(new Error('duplicate key value violates unique constraint 23505'))).toBe('permanent');
  });

  it('computes bounded exponential backoff with jitter', () => {
    const d0 = computeBackoffDelayMs(0, 0);
    const d2 = computeBackoffDelayMs(2, 0);
    const d10 = computeBackoffDelayMs(10, 1);

    expect(d0).toBe(1000);
    expect(d2).toBe(4000);
    expect(d10).toBeLessThanOrEqual(37_500);
  });

  it('detects server conflicts when server updated_at is newer than base_updated_at', () => {
    const mutation: OutboxMutation = {
      id: 'mut-1',
      type: 'upsert_profile',
      payload: { id: 'user-1', updates: { bio: 'Offline bio' } },
      created_at: '2026-12-03T10:00:00.000Z',
      base_updated_at: '2026-12-03T09:00:00.000Z',
    };

    const noConflict = detectServerConflict({
      mutation,
      serverUpdatedAt: '2026-12-03T08:59:00.000Z',
    });
    expect(noConflict).toBeNull();

    const conflict = detectServerConflict({
      mutation,
      serverUpdatedAt: '2026-12-03T09:30:00.000Z',
      serverPayload: { bio: 'Server bio' },
    });
    expect(conflict).not.toBeNull();
    expect(conflict?.entityType).toBe('profile');
    expect(conflict?.localPayload).toEqual({ bio: 'Offline bio' });
  });

  it('deduplicates realtime & optimistic records by id', () => {
    const items = [
      { id: 'm1', text: 'first' },
      { id: 'm2', text: 'second' },
      { id: 'm1', text: 'duplicate' },
    ];
    const deduped = deduplicateById(items);
    expect(deduped).toHaveLength(2);
    expect(deduped.map((i) => i.id)).toEqual(['m1', 'm2']);
  });

  it('enforces role boundaries for approved, pending, rejected, removed, steward, and founder', () => {
    expect(canAccessResource('pending', false, 'approved', 'builder')).toBe(false);
    expect(canAccessResource('rejected', false, 'approved', 'builder')).toBe(false);
    expect(canAccessResource('removed', false, 'approved', 'builder')).toBe(false);
    expect(canAccessResource('approved', false, 'approved', 'builder')).toBe(true);
    expect(canAccessResource('approved', false, 'steward', 'builder')).toBe(false);
    expect(canAccessResource('approved', false, 'steward', 'steward')).toBe(true);
    expect(canAccessResource('approved', false, 'admin', 'steward')).toBe(false);
    expect(canAccessResource('approved', true, 'admin', 'founder')).toBe(true);

    expect(getRoleDisplayLabel('founder', true)).toBe('Founder');
    expect(getRoleDisplayLabel('steward', false)).toBe('Steward');
    expect(getRoleDisplayLabel('builder', false)).toBe('Builder');

    const members = [
      { id: 'pm1', project_id: 'p1', profile_id: 'u1', role: 'project_lead' as const, joined_at: '' },
      { id: 'pm2', project_id: 'p1', profile_id: 'u2', role: 'builder' as const, joined_at: '' },
    ];
    expect(canManageProject('u1', false, 'p1', members)).toBe(true);
    expect(canManageProject('u2', false, 'p1', members)).toBe(false);
    expect(canManageProject('u2', true, 'p1', members)).toBe(true);
  });

  it('validates chat bodies, profile updates, and attachment uploads safely', () => {
    expect(validateChatBody('   ').ok).toBe(false);
    expect(validateChatBody('Hello Vantage!').ok).toBe(true);

    expect(validateProfileUpdate({ full_name: 'A' }).ok).toBe(false);
    expect(validateProfileUpdate({ full_name: 'Aanya Verma', bio: 'Builder' }).ok).toBe(true);

    expect(sanitizeFileName('../../evil script (1).png')).toBe('.._.._evil_script_1_.png');

    expect(
      validateAttachmentFile({
        name: 'malware.exe',
        type: 'application/x-msdownload',
        size: 1024,
      }).ok
    ).toBe(false);

    expect(
      validateAttachmentFile({
        name: 'huge.png',
        type: 'image/png',
        size: MAX_ATTACHMENT_BYTES + 1,
      }).ok
    ).toBe(false);

    expect(
      validateAttachmentFile({
        name: 'architecture.png',
        type: 'image/png',
        size: 2048,
      }).ok
    ).toBe(true);
  });

  it('calculates weighted contributions summing to 100.0% and respects admin overrides', () => {
    const now = new Date().toISOString();
    const tasks = [
      {
        id: 't1',
        project_id: 'p1',
        phase: 'Architecture' as const,
        title: 'Schema',
        weight: 3 as const,
        role_type: 'Owner / Lead' as const,
        assigned_to: 'u1',
        is_done: true,
        is_launch_critical: false,
        verified_by_admin: false,
        created_at: now,
      },
      {
        id: 't2',
        project_id: 'p1',
        phase: 'Core Build' as const,
        title: 'API',
        weight: 3 as const,
        role_type: 'Core Contributor' as const,
        assigned_to: 'u2',
        is_done: true,
        is_launch_critical: false,
        verified_by_admin: false,
        created_at: now,
      },
      {
        id: 't3',
        project_id: 'p1',
        phase: 'QA & Launch' as const,
        title: 'Tests',
        weight: 4 as const,
        role_type: 'Reviewer / QA' as const,
        assigned_to: 'u3',
        is_done: true,
        is_launch_critical: false,
        verified_by_admin: false,
        created_at: now,
      },
    ];

    expect(calculateProjectProgress(tasks, 'p1')).toBe(100);
    const rows = calculateProjectContributions(tasks, [], [], 'p1');
    const sum = Math.round(rows.reduce((s, r) => s + r.calculatedPct, 0) * 10) / 10;
    expect(sum).toBe(100);

    const overridden = calculateProjectContributions(
      tasks,
      [],
      [
        {
          id: 'ov1',
          project_id: 'p1',
          user_id: 'u1',
          override_pct: 50,
          note: 'Lead architecture',
          updated_at: now,
        },
      ],
      'p1'
    );
    const u1 = overridden.find((r) => r.userId === 'u1');
    expect(u1?.finalPct).toBe(50);
    expect(u1?.isOverridden).toBe(true);
  });

  it('allows stewards and founder to edit/remove channels and caps builders at 2 channels per 24h', () => {
    expect(canManageChannels({ status: 'approved', is_admin: true, global_role: 'founder' })).toBe(true);
    expect(canManageChannels({ status: 'approved', is_admin: false, global_role: 'steward' })).toBe(true);
    expect(canManageChannels({ status: 'approved', is_admin: false, global_role: 'builder' })).toBe(false);
    expect(canManageChannels({ status: 'pending', is_admin: false, global_role: 'steward' })).toBe(false);

    const nowMs = Date.parse('2026-12-04T12:00:00.000Z');
    const channels = [
      { created_by: 'b1', created_at: '2026-12-04T10:00:00.000Z' },
      { created_by: 'b1', created_at: '2026-12-04T11:30:00.000Z' },
      { created_by: 'b1', created_at: '2026-12-02T10:00:00.000Z' }, // >24h old
      { created_by: 'b2', created_at: '2026-12-04T11:00:00.000Z' },
    ];

    expect(
      getRemainingDailyChannels(
        channels,
        { id: 'b1', status: 'approved', is_admin: false, global_role: 'builder' },
        nowMs
      )
    ).toEqual({ used: 2, limit: 2, remaining: 0 });

    expect(
      getRemainingDailyChannels(
        channels,
        { id: 'b2', status: 'approved', is_admin: false, global_role: 'builder' },
        nowMs
      )
    ).toEqual({ used: 1, limit: 2, remaining: 1 });

    const stewardQuota = getRemainingDailyChannels(
      channels,
      { id: 's1', status: 'approved', is_admin: false, global_role: 'steward' },
      nowMs
    );
    expect(stewardQuota.limit).toBeNull();
    expect(stewardQuota.remaining).toBe(Number.POSITIVE_INFINITY);
  });
});
