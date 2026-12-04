import React, { useEffect, useMemo, useState } from 'react';
import { FolderGit2, Hash, Moon, Search, Sun, User, X } from 'lucide-react';
import { ENABLE_CHAT } from '../lib/supabase';
import type { IdeaChannel, NavTab, Profile, Project, ThemeMode } from '../types/vantage';

interface CommandPaletteProps {
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  profiles: Profile[];
  projects: Project[];
  channels: IdeaChannel[];
  onNavigate: (tab: NavTab) => void;
  onOpenChannel: (channelId: string) => void;
  onInspectMember: (member: Profile) => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  meta?: string;
  icon: React.ReactNode;
  action: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onToggleOpen,
  onClose,
  theme,
  onToggleTheme,
  profiles,
  projects,
  channels,
  onNavigate,
  onOpenChannel,
  onInspectMember,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onToggleOpen();
      } else if (e.key === 'Escape' && open) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onToggleOpen, onClose]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    const quickNav: { id: NavTab; label: string }[] = [
      { id: 'profile', label: 'Go to My Profile' },
      ...(ENABLE_CHAT ? [{ id: 'chat' as NavTab, label: 'Go to Chat & DMs' }] : []),
      { id: 'projects', label: 'Go to Projects & Ideas' },
      { id: 'community', label: 'Go to Community & Skills' },
    ];
    for (const nav of quickNav) {
      if (!q || nav.label.toLowerCase().includes(q)) {
        list.push({
          id: `nav-${nav.id}`,
          group: 'Navigation',
          label: nav.label,
          icon: <Search className="h-4 w-4 text-[var(--accent-bright)]" />,
          action: () => onNavigate(nav.id),
        });
      }
    }

    if (!q || 'theme sumi portal dark light'.includes(q)) {
      list.push({
        id: 'toggle-theme',
        group: 'Navigation',
        label: `Switch to ${theme === 'sumi' ? 'Obsidian Portal (Dark)' : 'Sumi-nagashi (Light)'}`,
        icon:
          theme === 'sumi' ? (
            <Moon className="h-4 w-4 text-[var(--accent-bright)]" />
          ) : (
            <Sun className="h-4 w-4 text-[var(--accent-bright)]" />
          ),
        action: onToggleTheme,
      });
    }

    for (const ch of channels) {
      if (!q || ch.name.toLowerCase().includes(q)) {
        list.push({
          id: `ch-${ch.id}`,
          group: 'Channels',
          label: `#${ch.name}`,
          meta: ch.description,
          icon: <Hash className="h-4 w-4 text-[var(--accent-bright)]" />,
          action: () => onOpenChannel(ch.id),
        });
      }
    }

    for (const m of profiles.filter((p) => p.status === 'approved')) {
      const match =
        !q ||
        m.full_name.toLowerCase().includes(q) ||
        m.role_title.toLowerCase().includes(q) ||
        m.expert_skills.some((s) => s.toLowerCase().includes(q)) ||
        m.learning_skills.some((s) => s.toLowerCase().includes(q));
      if (match) {
        list.push({
          id: `m-${m.id}`,
          group: 'Members',
          label: m.full_name,
          meta: `${m.role_title} · ${m.expert_skills.slice(0, 2).join(', ')}`,
          icon: <User className="h-4 w-4 text-[var(--accent-bright)]" />,
          action: () => onInspectMember(m),
        });
      }
    }

    for (const p of projects) {
      if (
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.tech_stack.some((t) => t.toLowerCase().includes(q))
      ) {
        list.push({
          id: `p-${p.id}`,
          group: 'Projects',
          label: p.title,
          meta: p.status.replace('_', ' '),
          icon: <FolderGit2 className="h-4 w-4 text-[var(--accent-bright)]" />,
          action: () => onNavigate('projects'),
        });
      }
    }

    return list.slice(0, 14);
  }, [query, theme, channels, profiles, projects, onNavigate, onToggleTheme, onOpenChannel, onInspectMember]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 backdrop-blur-sm pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="vantage-card w-full max-w-xl rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3.5">
          <Search className="h-4 w-4 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[activeIndex]) {
                e.preventDefault();
                items[activeIndex].action();
                onClose();
              }
            }}
            placeholder="Type a skill, member, channel, project, or command..."
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
          />
          <button
            onClick={onClose}
            aria-label="Close command palette"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
              No matching results.
            </p>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                onClick={() => {
                  item.action();
                  onClose();
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  idx === activeIndex
                    ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'hover:bg-[var(--accent-soft)]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  <span className="text-sm font-medium truncate">{item.label}</span>
                </span>
                <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[45%]">
                  {item.meta ?? item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
