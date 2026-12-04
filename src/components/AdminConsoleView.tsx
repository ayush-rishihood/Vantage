import React, { useMemo, useState } from 'react';
import { Check, Loader2, Search, ShieldCheck, Trash2, UserCheck, UserX } from 'lucide-react';
import { getRoleDisplayLabel } from '../lib/syncEngine';
import { ConfirmDialog } from './ui/ConfirmDialog';
import type { GlobalRole, MemberStatus, Profile } from '../types/vantage';

interface AdminConsoleViewProps {
  profiles: Profile[];
  adminEmail: string;
  isFounder: boolean;
  onSetMemberStatus: (
    memberId: string,
    status: MemberStatus,
    reason?: string
  ) => Promise<void>;
  onSetMemberRole?: (
    memberId: string,
    role: GlobalRole,
    reason?: string
  ) => Promise<void>;
  onNotify?: (kind: 'success' | 'error' | 'info', message: string) => void;
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  profiles,
  adminEmail,
  isFounder,
  onSetMemberStatus,
  onSetMemberRole,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dialogTarget, setDialogTarget] = useState<{
    member: Profile;
    nextStatus: 'removed' | 'rejected';
  } | null>(null);
  const [roleTarget, setRoleTarget] = useState<{
    member: Profile;
    nextRole: GlobalRole;
  } | null>(null);

  const q = query.trim().toLowerCase();
  const filterList = (list: Profile[]) =>
    !q
      ? list
      : list.filter(
          (m) =>
            m.full_name.toLowerCase().includes(q) ||
            m.email.toLowerCase().includes(q) ||
            m.role_title.toLowerCase().includes(q)
        );

  const pending = useMemo(
    () => filterList(profiles.filter((p) => p.status === 'pending')),
    [profiles, q]
  );
  const approved = useMemo(
    () => filterList(profiles.filter((p) => p.status === 'approved' && !p.is_admin)),
    [profiles, q]
  );
  const removed = useMemo(
    () =>
      filterList(
        profiles.filter((p) => p.status === 'removed' || p.status === 'rejected')
      ),
    [profiles, q]
  );

  const handleDirectAction = async (member: Profile, status: 'approved') => {
    if (busyId) return;
    setBusyId(member.id);
    try {
      await onSetMemberStatus(member.id, status);
      onNotify?.('success', `${member.full_name} is now approved.`);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Could not update member status.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="vantage-card rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold text-[var(--accent-bright)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Sole Admin Access
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold">
            Member Gatekeeper
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Locked strictly to <strong>{adminEmail}</strong>. Approve incoming Google
            OAuth requests or revoke member access with audit logging.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter members..."
            aria-label="Filter members"
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
      </div>

      {/* Pending Requests */}
      <section className="vantage-card rounded-3xl p-6 space-y-4">
        <h2 className="font-display text-base font-bold">
          Pending Approval ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            No pending requests right now.
          </p>
        ) : (
          <div className="space-y-2.5">
            {pending.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4"
              >
                <div>
                  <p className="text-sm font-bold">{m.full_name}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {m.email} · {m.role_title}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    disabled={busyId === m.id}
                    onClick={() => void handleDirectAction(m, 'approved')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {busyId === m.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    Approve
                  </button>
                  <button
                    disabled={busyId === m.id}
                    onClick={() => setDialogTarget({ member: m, nextStatus: 'rejected' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 px-3.5 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 disabled:opacity-60"
                  >
                    <UserX className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Approved Members */}
      <section className="vantage-card rounded-3xl p-6 space-y-4">
        <h2 className="font-display text-base font-bold">
          Approved Members ({approved.length})
        </h2>
        <div className="space-y-2">
          {approved.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold">{m.full_name}</p>
                  <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-bright)]">
                    {getRoleDisplayLabel(m.global_role, m.is_admin)}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {m.email} · {m.role_title}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isFounder && onSetMemberRole && (
                  <select
                    aria-label={`Role for ${m.full_name}`}
                    value={m.global_role ?? 'builder'}
                    disabled={busyId === m.id}
                    onChange={(e) => {
                      const nextRole = e.target.value as GlobalRole;
                      if (nextRole !== (m.global_role ?? 'builder')) {
                        setRoleTarget({ member: m, nextRole });
                      }
                    }}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg-base)] px-2.5 py-1.5 text-xs font-semibold outline-none"
                  >
                    <option value="builder">Builder</option>
                    <option value="steward">Steward</option>
                  </select>
                )}
                {isFounder && (
                  <button
                    disabled={busyId === m.id}
                    onClick={() => setDialogTarget({ member: m, nextStatus: 'removed' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Removed / Revoked */}
      {removed.length > 0 && (
        <section className="vantage-card rounded-3xl p-6 space-y-3">
          <h2 className="font-display text-base font-bold text-[var(--text-muted)]">
            Removed / Revoked ({removed.length})
          </h2>
          {removed.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between rounded-2xl border border-[var(--border)] px-4 py-2.5"
            >
              <span className="text-xs text-[var(--text-muted)]">
                {m.full_name} ({m.email}) · {m.status}
              </span>
              <button
                disabled={busyId === m.id}
                onClick={() => void handleDirectAction(m, 'approved')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-bright)] disabled:opacity-60"
              >
                <UserCheck className="h-3.5 w-3.5" /> Restore
              </button>
            </div>
          ))}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(dialogTarget)}
        title={
          dialogTarget?.nextStatus === 'rejected'
            ? 'Reject membership request?'
            : 'Remove member from Vantage11?'
        }
        description={
          dialogTarget?.nextStatus === 'rejected'
            ? 'This applicant will remain blocked from accessing community channels, projects, and member profiles.'
            : 'This member will immediately lose access to Vantage11 at both the UI and database layers.'
        }
        confirmLabel={
          dialogTarget?.nextStatus === 'rejected' ? 'Reject request' : 'Remove member'
        }
        variant="danger"
        subject={
          dialogTarget
            ? {
                name: dialogTarget.member.full_name,
                subtitle: `${dialogTarget.member.email} · ${dialogTarget.member.role_title}`,
                avatarUrl: dialogTarget.member.avatar_url,
              }
            : undefined
        }
        consequences={
          dialogTarget?.nextStatus === 'removed'
            ? [
                'Revokes access to chat channels, direct messages, projects, and the member directory.',
                'Preserves historical task completions and chat attribution.',
                'Records an immutable admin audit log entry (can be restored later).',
              ]
            : [
                'Marks this request as rejected and blocks community access.',
                'Records an immutable admin audit log entry.',
              ]
        }
        showReasonField
        reasonLabel="Audit reason (optional)"
        reasonPlaceholder="e.g., Offboarded from team, duplicate account..."
        onClose={() => setDialogTarget(null)}
        onConfirm={async (reason) => {
          if (!dialogTarget) return;
          await onSetMemberStatus(dialogTarget.member.id, dialogTarget.nextStatus, reason);
          onNotify?.(
            'success',
            dialogTarget.nextStatus === 'rejected'
              ? `Rejected ${dialogTarget.member.full_name}.`
              : `Removed ${dialogTarget.member.full_name} from Vantage11.`
          );
        }}
      />

      <ConfirmDialog
        open={Boolean(roleTarget)}
        title={`Change role to ${roleTarget?.nextRole === 'steward' ? 'Steward' : 'Builder'}?`}
        description="Updates community permissions immediately and writes an immutable audit log."
        confirmLabel="Update role"
        variant="primary"
        subject={
          roleTarget
            ? {
                name: roleTarget.member.full_name,
                subtitle: `${roleTarget.member.email} · Current: ${getRoleDisplayLabel(roleTarget.member.global_role)}`,
                avatarUrl: roleTarget.member.avatar_url,
              }
            : undefined
        }
        consequences={
          roleTarget?.nextRole === 'steward'
            ? [
                'Stewards can approve/reject pending requests and verify completed project tasks.',
                'Cannot remove the Founder, change global roles, or view security audit logs.',
              ]
            : [
                'Returns member to standard Builder permissions (create projects, chat, pitch ideas, complete tasks).',
              ]
        }
        showReasonField
        reasonLabel="Audit reason (optional)"
        onClose={() => setRoleTarget(null)}
        onConfirm={async (reason) => {
          if (!roleTarget || !onSetMemberRole) return;
          await onSetMemberRole(roleTarget.member.id, roleTarget.nextRole, reason);
          onNotify?.(
            'success',
            `Updated ${roleTarget.member.full_name} to ${getRoleDisplayLabel(roleTarget.nextRole)}.`
          );
        }}
      />
    </div>
  );
};
