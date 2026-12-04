import React, { useState } from 'react';
import {
  Compass,
  Download,
  FolderGit2,
  LogOut,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { VantageLogo } from './VantageLogo';
import { ENABLE_CHAT } from '../lib/supabase';
import type { NavTab, Profile, ThemeMode } from '../types/vantage';

interface AppShellProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  currentUser: Profile;
  isAdmin: boolean;
  unreadChatCount: number;
  pendingCount: number;
  isOnline: boolean;
  isSyncing: boolean;
  outboxCount: number;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  needPwaRefresh?: boolean;
  onApplyPwaRefresh?: () => void;
  onOpenCommandPalette: () => void;
  onFlushOutbox: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'vantage_sidebar_collapsed';

export const AppShell: React.FC<AppShellProps> = ({
  theme,
  onToggleTheme,
  activeTab,
  onSelectTab,
  currentUser,
  isAdmin,
  unreadChatCount,
  pendingCount,
  isOnline,
  isSyncing,
  outboxCount,
  canInstallPwa,
  onInstallPwa,
  needPwaRefresh,
  onApplyPwaRefresh,
  onOpenCommandPalette,
  onFlushOutbox,
  onSignOut,
  children,
}) => {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    { id: 'profile', label: 'Profile', icon: <User className="h-4 w-4 shrink-0" /> },
    ...(ENABLE_CHAT
      ? [
          {
            id: 'chat' as NavTab,
            label: 'Chat',
            icon: <MessageSquare className="h-4 w-4 shrink-0" />,
            badge: unreadChatCount > 0 ? unreadChatCount : undefined,
          },
        ]
      : []),
    { id: 'projects', label: 'Projects', icon: <FolderGit2 className="h-4 w-4 shrink-0" /> },
    { id: 'community', label: 'Community', icon: <Compass className="h-4 w-4 shrink-0" /> },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Admin',
      icon: <ShieldCheck className="h-4 w-4 shrink-0" />,
      badge: pendingCount > 0 ? pendingCount : undefined,
    });
  }

  const activeLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Profile';

  return (
    <div className="relative z-10 min-h-screen flex flex-col md:flex-row">
      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 md:order-2">
        {/* Sticky Frosted Glass Top Bar */}
        <header className="vantage-glass sticky top-0 z-20 border-b border-[var(--border)] px-4 md:px-6 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 md:hidden">
            <VantageLogo size={26} theme={theme} />
            <span className="font-display text-sm font-bold">{activeLabel}</span>
          </div>

          <button
            onClick={onOpenCommandPalette}
            aria-label="Open command palette"
            className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-muted)] hover:border-[var(--border-strong)] transition flex-1 max-w-sm"
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate hidden sm:inline">
              Search members, skills, projects, chats...
            </span>
            <span className="truncate sm:hidden">Search...</span>
            <kbd className="ml-auto hidden sm:inline-block rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px]">
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-2">
            {needPwaRefresh && onApplyPwaRefresh && (
              <button
                onClick={onApplyPwaRefresh}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
              >
                <RefreshCw className="h-3 w-3" />
                <span className="hidden sm:inline">Update Ready</span>
              </button>
            )}
            <button
              onClick={onFlushOutbox}
              title={isOnline ? 'Connected & synced' : 'Offline mode — changes queued locally'}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium border border-[var(--border)] bg-[var(--bg-elevated)]"
              style={{ color: isOnline ? 'var(--success)' : 'var(--warning)' }}
            >
              {isSyncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : isOnline ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {isSyncing ? 'Syncing' : isOnline ? 'Live' : 'Offline'}
              </span>
              {outboxCount > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white tabular-nums">
                  {outboxCount}
                </span>
              )}
            </button>

            <button
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {theme === 'sumi' ? (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Portal</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sumi</span>
                </>
              )}
            </button>

            {/* Mobile Account Popover */}
            <div className="relative md:hidden">
              <button
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Account menu"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--accent-fg)]"
              >
                {currentUser.full_name.charAt(0).toUpperCase()}
              </button>
              {mobileMenuOpen && (
                <div className="vantage-card absolute right-0 mt-2 w-52 rounded-2xl p-2 space-y-1 z-50">
                  <div className="px-3 py-2 border-b border-[var(--border)]">
                    <p className="text-xs font-bold truncate">{currentUser.full_name}</p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {currentUser.email}
                    </p>
                  </div>
                  {canInstallPwa && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onInstallPwa();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium hover:bg-[var(--accent-soft)]"
                    >
                      <Download className="h-3.5 w-3.5" /> Install Vantage App
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onSignOut();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 md:p-7 pb-24 md:pb-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Desktop Collapsible Frosted Glass Rail */}
      <aside
        className={`hidden md:flex md:order-first flex-col justify-between vantage-glass border-r border-[var(--border)] sticky top-0 h-screen shrink-0 transition-all duration-200 ${
          collapsed ? 'w-20 px-3 py-4' : 'w-64 px-4 py-4'
        }`}
      >
        <div className="space-y-6">
          <div
            className={`flex items-center ${
              collapsed ? 'flex-col gap-2.5' : 'justify-between px-1.5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <VantageLogo size={32} theme={theme} className="shrink-0" />
              {!collapsed && (
                <div>
                  <p className="font-display text-base font-extrabold tracking-tight leading-none">
                    VANTAGE
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                    {theme === 'sumi' ? 'Sumi-nagashi' : 'Obsidian Portal'}
                  </p>
                </div>
              )}
            </div>
            <button
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav aria-label="Primary navigation" className="space-y-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  title={collapsed ? item.label : undefined}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex w-full items-center ${
                    collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
                  } py-2.5 rounded-xl text-sm font-medium ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="relative z-10 flex items-center gap-2.5">
                    {item.icon}
                    {!collapsed && <span>{item.label}</span>}
                  </span>
                  {!collapsed && item.badge !== undefined && (
                    <>
                      {' '}
                      <span className="relative z-10 rounded-full bg-blue-700 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5 pt-4 border-t border-[var(--border)]">
          {canInstallPwa && !collapsed && (
            <button
              onClick={onInstallPwa}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent-bright)] hover:opacity-90 transition"
            >
              <Download className="h-3.5 w-3.5" />
              Install Vantage App
            </button>
          )}

          <div
            className={`flex items-center ${
              collapsed ? 'justify-center' : 'justify-between'
            } gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-2.5`}
          >
            {(currentUser.is_admin || currentUser.global_role === 'founder') && (
              <div className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-strong)] flex items-center justify-center shrink-0">
                <VantageLogo size={20} theme={theme} />
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">{currentUser.full_name}</p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {isAdmin ? 'Founder' : currentUser.role_title}
                </p>
              </div>
            )}
            <button
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 vantage-glass border-t border-[var(--border)] px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] flex items-center justify-around"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-w-[56px] min-h-[44px] rounded-xl px-2 py-1 text-[11px] font-medium ${
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-bright)] font-semibold'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <span className="relative z-10">{item.icon}</span>
              <span className="relative z-10 mt-0.5 leading-none">{item.label}</span>
              {item.badge !== undefined && (
                <>
                  {' '}
                  <span className="absolute top-1 right-2 z-10 rounded-full bg-blue-700 px-1.5 text-[9px] font-bold text-white tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
