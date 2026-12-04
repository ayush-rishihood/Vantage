import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, ShieldCheck, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  subject?: {
    name: string;
    subtitle?: string;
    avatarUrl?: string;
  };
  consequences?: string[];
  showReasonField?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  variant = 'danger',
  subject,
  consequences = [],
  showReasonField = false,
  reasonLabel = 'Reason (optional)',
  reasonPlaceholder = 'Add an audit note...',
  onConfirm,
  onClose,
}) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setReason('');
      setErrorMsg(null);
      setSubmitting(false);
      setTimeout(() => cancelBtnRef.current?.focus(), 0);
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        className="vantage-card w-full max-w-md rounded-3xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-2xl shrink-0 ${
                variant === 'danger'
                  ? 'bg-rose-500/15 text-rose-500'
                  : 'bg-[var(--accent-soft)] text-[var(--accent-bright)]'
              }`}
            >
              {variant === 'danger' ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 id="confirm-dialog-title" className="font-display text-base font-extrabold">
                {title}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">{description}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {subject && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5 flex items-center gap-3">
            {subject.avatarUrl ? (
              <img
                src={subject.avatarUrl}
                alt={subject.name}
                className="h-10 w-10 rounded-xl object-cover shrink-0"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center font-display text-sm font-bold shrink-0">
                {subject.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{subject.name}</p>
              {subject.subtitle && (
                <p className="text-xs text-[var(--text-muted)] truncate">{subject.subtitle}</p>
              )}
            </div>
          </div>
        )}

        {consequences.length > 0 && (
          <ul className="rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5 space-y-1.5 text-xs text-[var(--text-secondary)] list-disc list-inside">
            {consequences.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}

        {showReasonField && (
          <label className="block space-y-1.5 text-xs font-semibold">
            <span className="text-[var(--text-muted)]">{reasonLabel}</span>
            <textarea
              rows={2}
              value={reason}
              disabled={submitting}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs outline-none focus:border-[var(--border-strong)]"
            />
          </label>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-500"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border)]">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold hover:bg-[var(--accent-soft)] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
              variant === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-95'
            }`}
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
