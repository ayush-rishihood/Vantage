import React, { useMemo, useState } from 'react';
import { BookOpen, Flame, FolderGit2, Lightbulb, Search, Sparkles, Users } from 'lucide-react';
import { getRoleDisplayLabel } from '../lib/syncEngine';
import type { Idea, Profile, Project, ProjectTask } from '../types/vantage';

interface CommunityViewProps {
  profiles: Profile[];
  projects: Project[];
  tasks: ProjectTask[];
  ideas: Idea[];
  onInspectMember: (member: Profile) => void;
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  profiles,
  projects,
  tasks,
  ideas,
  onInspectMember,
}) => {
  const [query, setQuery] = useState('');
  const [skillMode, setSkillMode] = useState<'all' | 'expert' | 'learning'>('all');

  const approved = useMemo(
    () => profiles.filter((p) => p.status === 'approved'),
    [profiles]
  );

  const learningSquads = useMemo(() => {
    const map = new Map<string, Profile[]>();
    for (const member of approved) {
      for (const skill of member.learning_skills) {
        const list = map.get(skill) ?? [];
        list.push(member);
        map.set(skill, list);
      }
    }
    return Array.from(map.entries())
      .filter(([, members]) => members.length >= 2)
      .sort((a, b) => b[1].length - a[1].length);
  }, [approved]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return approved.filter((m) => {
      if (!q) return true;
      const nameMatch =
        m.full_name.toLowerCase().includes(q) ||
        m.role_title.toLowerCase().includes(q) ||
        getRoleDisplayLabel(m.global_role, m.is_admin).toLowerCase().includes(q);
      const expertMatch = m.expert_skills.some((s) => s.toLowerCase().includes(q));
      const learnMatch = m.learning_skills.some((s) => s.toLowerCase().includes(q));
      if (skillMode === 'expert') return nameMatch || expertMatch;
      if (skillMode === 'learning') return nameMatch || learnMatch;
      return nameMatch || expertMatch || learnMatch;
    });
  }, [approved, query, skillMode]);

  return (
    <div className="space-y-6">
      {/* Pulse KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            label: 'Active Builders',
            value: approved.length,
            icon: <Users className="h-4 w-4 text-[var(--accent-bright)]" />,
          },
          {
            label: 'Tracked Projects',
            value: projects.length,
            icon: <FolderGit2 className="h-4 w-4 text-[var(--accent-bright)]" />,
          },
          {
            label: 'Tasks Shipped',
            value: tasks.filter((t) => t.is_done).length,
            icon: <Flame className="h-4 w-4 text-[var(--accent-bright)]" />,
          },
          {
            label: 'Active Ideas',
            value: ideas.filter((i) => i.status === 'brainstorming').length,
            icon: <Lightbulb className="h-4 w-4 text-[var(--accent-bright)]" />,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="vantage-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>{kpi.label}</span>
              {kpi.icon}
            </div>
            <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums">
              {kpi.value}
            </p>
          </div>
        ))}
      </section>

      {/* Filter & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="vantage-card flex-1 flex items-center gap-3 rounded-2xl px-4 py-2.5">
          <Search className="h-4 w-4 text-[var(--text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search members, expert skills, or learning goals..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
          />
        </div>
        <div className="flex gap-1.5">
          {(['all', 'expert', 'learning'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setSkillMode(tab)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold capitalize ${
                skillMode === tab
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {tab === 'all' ? 'All' : tab === 'expert' ? 'Expert At' : 'Learning'}
            </button>
          ))}
        </div>
      </div>

      {/* Learning Together Squads */}
      {learningSquads.length > 0 && (
        <div className="vantage-card rounded-3xl p-5 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-bright)] flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            Learning Together Squads
          </p>
          <div className="flex flex-wrap gap-2.5">
            {learningSquads.map(([skill, members]) => (
              <button
                key={skill}
                onClick={() => {
                  setSkillMode('learning');
                  setQuery(skill);
                }}
                className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2 text-left hover:border-[var(--border-strong)] transition"
              >
                <p className="text-xs font-bold">{skill}</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {members.map((m) => m.full_name.split(' ')[0]).join(', ')} ({members.length})
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Member Directory Grid */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((member) => (
          <button
            key={member.id}
            onClick={() => onInspectMember(member)}
            className="vantage-card rounded-3xl p-5 text-left space-y-3.5 hover:border-[var(--border-strong)] transition"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="font-display text-base font-bold truncate">{member.full_name}</h3>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      member.is_admin || member.global_role === 'founder'
                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                        : member.global_role === 'steward'
                          ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border)]'
                    }`}
                  >
                    {getRoleDisplayLabel(member.global_role, member.is_admin)}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">{member.role_title}</p>
              </div>
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-bright)] shrink-0">
                {member.availability}
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {member.expert_skills.slice(0, 4).map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-bright)]"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    {s}
                  </span>
                ))}
              </div>
              {member.learning_skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {member.learning_skills.slice(0, 3).map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                    >
                      <BookOpen className="h-2.5 w-2.5 text-emerald-500" />
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
