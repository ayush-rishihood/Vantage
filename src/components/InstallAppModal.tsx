import React from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import type { InstallPlatform } from '../hooks/useThemeAndPwa';
import type { ThemeMode } from '../types/vantage';
import { VantageLogo } from './VantageLogo';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  platform: InstallPlatform;
  canNativePrompt: boolean;
  isInstalled: boolean;
  onTriggerNativeInstall: () => Promise<boolean>;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  onClose,
  theme,
  platform,
  canNativePrompt,
  isInstalled,
  onTriggerNativeInstall,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-vantage-title"
    >
      <div
        className="vantage-card w-full max-w-md rounded-3xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)]">
              <VantageLogo size={28} theme={theme} />
            </div>
            <div>
              <h2 id="install-vantage-title" className="font-display text-lg font-extrabold">
                Install Vantage11
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Progressive Web App · Offline-first &amp; instant launch
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close install guide"
            className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-bright)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isInstalled ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: 'var(--success)' }} />
            <p className="text-xs text-[var(--text-secondary)]">
              Vantage11 is already running in installed app mode on this device.
            </p>
          </div>
        ) : canNativePrompt ? (
          <div className="space-y-4">
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Install Vantage11 directly from your browser for a standalone window, app
              shortcuts, and offline-first caching.
            </p>
            <button
              onClick={async () => {
                const accepted = await onTriggerNativeInstall();
                if (accepted) onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--accent-fg)] hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-bright)]"
            >
              <Download className="h-4 w-4" />
              Install Vantage11 App
            </button>
          </div>
        ) : platform === 'ios-safari' ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Smartphone className="h-3.5 w-3.5" /> iPhone &amp; iPad (Safari)
            </p>
            <ol className="space-y-2.5 text-xs text-[var(--text-secondary)]">
              <li className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3 flex items-center gap-3">
                <Share className="h-4 w-4 shrink-0 text-[var(--accent-bright)]" />
                <span>
                  1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3 flex items-center gap-3">
                <PlusSquare className="h-4 w-4 shrink-0 text-[var(--accent-bright)]" />
                <span>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3 flex items-center gap-3">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-bright)]" />
                <span>
                  3. Tap <strong>Add</strong> — Vantage11 launches full-screen from your Home Screen.
                </span>
              </li>
            </ol>
          </div>
        ) : platform === 'mac-safari' ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Laptop className="h-3.5 w-3.5" /> macOS Safari
            </p>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
              <p>
                1. In Safari&apos;s menu bar, click <strong>File → Add to Dock…</strong> (or click
                the <strong>Share</strong> icon in the toolbar and choose{' '}
                <strong>Add to Dock</strong>).
              </p>
              <p>2. Vantage11 will run in its own standalone macOS Dock window.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <MoreVertical className="h-3.5 w-3.5" /> Browser Install Menu
            </p>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)] leading-relaxed">
              Open your browser menu (<strong>⋮</strong> or address-bar install icon) and
              select <strong>Install Vantage11</strong> or <strong>Add to Home screen</strong>.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
