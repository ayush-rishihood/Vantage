import React, { useMemo } from 'react';
import { ArrowUpRight, Flame, FolderGit2, Lightbulb, Sparkles, Users } from 'lucide-react';
import { calculateProjectProgress } from '../lib/contribution';
import type { Idea, NavTab, Profile, Project, ProjectTask } from '../types/vantage';

interface PulseDashboardProps {
  profiles: Profile[];
  projects: Project[];
  tasks: ProjectTask[];
  ideas: Idea[];
  onNavigate: (tab: NavTab) => void;
  onInspectMember: (member: Profile) => void;
}

export const PulseDashboard: React.FC<PulseDashboardProps> = ({
  profiles,
  projects,
  tasks,
  ideas,
  onNavigate,
  onInspectMember,
}) => {
  const approvedMembers = useMemo(
    () => profiles.filter((p) => p.status === 'approved'),
    [profiles]
  );

  const learningCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of approvedMembers) {
      for (const s of m.learning_skills) {
        map.set(s, (map.get(s) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [approvedMembers]);

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="vantage-card rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-bright)]">
            <Sparkles className="h-3.5 w-3.5" />
            Vantage Community Pulse
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            Build smarter. Ship together.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            At Vantage, great software doesn&apos;t just keep up—it moves business forward.
            Explore member specialties, track live project milestones, and pitch new ideas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            onClick={() => onNavigate('projects')}
            className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)] hover:opacity-95 transition"
          >
            View Projects
          </button>
          <button
            onClick={() => onNavigate('ideas')}
            className="rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-xs font-semibold hover:bg-[var(--accent-soft)] transition"
          >
            Open Idea Lab
          </button>
        </div>
      </section>

      {/* KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Active Builders',
            value: approvedMembers.length,
            icon: <Users className="h-4 w-4 text-[var(--accent-bright)]" />,
            tab: 'skills' as NavTab,
          },
          {
            label: 'Tracked Projects',
            value: projects.length,
            icon: <FolderGit2 className="h-4 w-4 text-[var(--accent-bright)]" />,
            tab: 'projects' as NavTab,
          },
          {
            label: 'Tasks Completed',
            value: tasks.filter((t) => t.is_done).length,
            icon: <Flame className="h-4 w-4 text-[var(--accent-bright)]" />,
            tab: 'projects' as NavTab,
          },
          {
            label: 'Active Ideas',
            value: ideas.filter((i) => i.status === 'brainstorming').length,
            icon: <Lightbulb className="h-4 w-4 text-[var(--accent-bright)]" />,
            tab: 'ideas' as NavTab,
          },
        ].map((stat) => (
          <button
            key={stat.label}
            onClick={() => onNavigate(stat.tab)}
            className="vantage-card rounded-2xl p-5 text-left hover:border-[var(--border-strong)] transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-muted)]">{stat.label}</span>
              {stat.icon}
            </div>
            <p className="mt-2 font-display text-3xl font-extrabold">{stat.value}</p>
          </button>
        ))}
      </section>

      {/* Two-Column Pulse */}
      <section className="grid lg:grid-cols-12 gap-6">
        {/* Active Projects Progress */}
        <div className="lg:col-span-7 vantage-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Projects In Motion</h2>
            <button
              onClick={() => onNavigate('projects')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-bright)] hover:underline"
            >
              All projects <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-3">
            {projects.slice(0, 4).map((proj) => {
              const pct = calculateProjectProgress(tasks, proj.id);
              return (
                <div
                  key={proj.id}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-sm">{proj.title}</p>
                      <p className="text-xs text-[var(--text-muted)]">{proj.tagline}</p>
                    </div>
                    <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-bright)]">
                      {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-bright)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Learning Radar & Builders */}
        <div className="lg:col-span-5 space-y-6">
          <div className="vantage-card rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Learning Radar</h2>
              <button
                onClick={() => onNavigate('skills')}
                className="text-xs font-semibold text-[var(--accent-bright)] hover:underline"
              >
                Explore matrix
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {learningCounts.map(([skill, count]) => (
                <span
                  key={skill}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium"
                >
                  <span>{skill}</span>
                  <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.2 text-[10px] font-bold text-[var(--accent-bright)]">
                    {count}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="vantage-card rounded-3xl p-6 space-y-3">
            <h2 className="font-display text-lg font-bold">Active Builders</h2>
            <div className="space-y-2">
              {approvedMembers.slice(0, 4).map((m) => (
                <button
                  key={m.id}
                  onClick={() => onInspectMember(m)}
                  className="flex w-full items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left hover:border-[var(--border-strong)] transition"
                >
                  <div>
                    <p className="text-sm font-semibold">{m.full_name}</p>
                    <p className="text-xs text-[var(--text-muted)]">{m.role_title}</p>
                  </div>
                  <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-bright)]">
                    {m.availability}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
