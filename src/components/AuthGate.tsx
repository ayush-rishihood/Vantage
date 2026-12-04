import React from 'react';
import { motion } from 'framer-motion';
import {
  Clock,
  Lock,
  Moon,
  ShieldAlert,
  Sparkles,
  Sun,
} from 'lucide-react';
import { VantageLogo } from './VantageLogo';
import type { Profile, ThemeMode } from '../types/vantage';

interface AuthGateProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  isSupabaseConfigured: boolean;
  currentUser: Profile | null;
  authError?: string | null;
  onClearAuthError?: () => void;
  onGoogleSignIn: () => Promise<void> | void;
  onSignOut: () => void;
}

const GoogleMark = () => (
  <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M21.35 12.23c0-.71-.06-1.4-.18-2.05H12v3.88h5.24a4.48 4.48 0 0 1-1.94 2.94v2.52h3.15c1.84-1.7 2.9-4.2 2.9-7.29Z" />
    <path fill="#34A853" d="M12 21.75c2.62 0 4.82-.87 6.43-2.37L15.28 16.9c-.89.6-2.03.95-3.28.95-2.53 0-4.68-1.71-5.45-4.01H3.3v2.6A9.72 9.72 0 0 0 12 21.75Z" />
    <path fill="#FBBC05" d="M6.55 13.84A5.85 5.85 0 0 1 6.24 12c0-.64.11-1.26.31-1.84v-2.6H3.3A9.75 9.75 0 0 0 2.25 12c0 1.57.38 3.06 1.05 4.44l3.25-2.6Z" />
    <path fill="#EA4335" d="M12 6.15c1.43 0 2.72.49 3.74 1.46l2.81-2.81C16.81 3.18 14.61 2.25 12 2.25A9.72 9.72 0 0 0 3.3 7.56l3.25 2.6C7.32 7.86 9.47 6.15 12 6.15Z" />
  </svg>
);

export const AuthGate: React.FC<AuthGateProps> = ({
  theme,
  onToggleTheme,
  isSupabaseConfigured,
  currentUser,
  authError,
  onClearAuthError,
  onGoogleSignIn,
  onSignOut,
}) => {
  const [oauthSubmitting, setOauthSubmitting] = React.useState(false);
  // Pending, Rejected, or Removed gate for authenticated users awaiting Admin approval
  if (currentUser && currentUser.status !== 'approved') {
    const isBlocked = currentUser.status === 'removed' || currentUser.status === 'rejected';
    return (
      <div className="relative z-10 min-h-screen flex items-center justify-center px-6 py-12">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="vantage-card max-w-md w-full rounded-3xl p-8 text-center"
        >
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-bright)]">
            {isBlocked ? <ShieldAlert className="h-7 w-7" /> : <Clock className="h-7 w-7" />}
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {currentUser.status === 'removed'
              ? 'Access Revoked'
              : currentUser.status === 'rejected'
                ? 'Request Not Approved'
                : 'Awaiting Admin Approval'}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            {currentUser.status === 'removed'
              ? `Your access for ${currentUser.email} was removed by the Vantage administrator.`
              : currentUser.status === 'rejected'
                ? `Your membership request for ${currentUser.email} was not approved by the Vantage administrator.`
                : `Signed in as ${currentUser.email}. Vantage is a curated builder community — the sole admin (vantage6174@gmail.com) must approve your request before you can enter.`}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              onClick={onSignOut}
              className="rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-sm font-medium hover:bg-[var(--accent-soft)] transition"
            >
              Sign out
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="relative z-10 min-h-screen flex flex-col justify-between px-6 py-8 md:px-12">
      {/* Top Nav */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <div className="flex items-center gap-3">
          <VantageLogo size={34} theme={theme} />
          <span className="font-display text-lg font-bold tracking-tight">
            VANTAGE
          </span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-[var(--border)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
            Community Hub
          </span>
        </div>
        <button
          onClick={onToggleTheme}
          className="vantage-glass inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
        >
          {theme === 'sumi' ? (
            <>
              <Moon className="h-3.5 w-3.5" />
              Obsidian Portal
            </>
          ) : (
            <>
              <Sun className="h-3.5 w-3.5" />
              Sumi Ink
            </>
          )}
        </button>
      </header>

      {/* Editorial Hero */}
      <main className="mx-auto my-auto grid w-full max-w-6xl gap-12 py-12 lg:grid-cols-12 lg:items-center">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="lg:col-span-7 space-y-6"
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-bright)]">
            <Sparkles className="h-3.5 w-3.5" />
            Offline-First · Weighted Impact · Curated Builders
          </div>

          <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05]">
            SOFTWARE
            <br />
            <span className="bg-gradient-to-r from-[var(--accent)] via-[var(--accent-bright)] to-sky-400 bg-clip-text text-transparent">
              BUILT FOR BUSINESS.
            </span>
          </h1>

          <p className="max-w-xl text-base sm:text-lg leading-relaxed text-[var(--text-secondary)]">
            Vantage is a community of builders creating reliable, scalable SaaS
            products. Track what everyone is mastering and learning, ship
            tracked projects with weighted contribution scoring, and brainstorm
            ideas even offline.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            {[
              { title: 'Skill & Learning Radar', desc: 'See specialties & study squads' },
              { title: 'Weighted Impact', desc: 'High-end contribution calculator' },
              { title: 'Works With No Net', desc: 'IndexedDB outbox auto-sync' },
            ].map((item) => (
              <div key={item.title} className="vantage-card rounded-2xl p-4">
                <p className="text-sm font-semibold">{item.title}</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">{item.desc}</p>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Sign-In Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08 }}
          className="lg:col-span-5"
        >
          <div className="vantage-card rounded-3xl p-7 sm:p-8 space-y-6">
            <div className="flex items-center gap-3">
              <VantageLogo size={38} theme={theme} />
              <div>
                <h2 className="font-display text-xl font-bold">Continue with Google</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Secure access for approved Vantage members
                </p>
              </div>
            </div>

            {isSupabaseConfigured ? (
              <div className="space-y-3">
                {authError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500 flex items-center justify-between gap-2"
                  >
                    <span>{authError}</span>
                    {onClearAuthError && (
                      <button
                        type="button"
                        onClick={onClearAuthError}
                        className="font-bold underline shrink-0"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                )}
                <button
                  disabled={oauthSubmitting}
                  onClick={async () => {
                    if (oauthSubmitting) return;
                    setOauthSubmitting(true);
                    try {
                      await onGoogleSignIn();
                    } finally {
                      setOauthSubmitting(false);
                    }
                  }}
                  className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[var(--accent)] px-5 py-3.5 text-sm font-semibold text-[var(--accent-fg)] shadow-lg hover:opacity-95 disabled:opacity-60"
                >
                  <GoogleMark />
                  <span>{oauthSubmitting ? 'Opening Google…' : 'Continue with Google'}</span>
                </button>
                <p className="px-1 text-center text-xs leading-relaxed text-[var(--text-muted)]">
                  Your Google account is used only to sign in. New members are reviewed before
                  community access is granted.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                <p className="font-semibold text-[var(--text-primary)]">Google sign-in is being connected.</p>
                <p className="mt-1.5 text-xs">
                  Add the Supabase public URL and anonymous key to the deployment, then enable the
                  Google provider in Supabase. No member accounts are exposed until this is complete.
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] pt-1">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>
                Only <strong>vantage6174@gmail.com</strong> holds admin rights to
                approve or remove members.
              </span>
            </div>
          </div>
        </motion.div>
      </main>

      <footer className="mx-auto w-full max-w-6xl text-xs text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-2">
        <span>Vantage — Software that helps move business forward.</span>
        <span>Protected by Google OAuth · PWA + Offline Ready</span>
      </footer>
    </div>
  );
};
