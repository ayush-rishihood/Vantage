import React, { useMemo, useState } from 'react';
import { BookOpen, Search, Sparkles, Users } from 'lucide-react';
import type { Profile } from '../types/vantage';

interface SkillMatrixViewProps {
  profiles: Profile[];
  onInspectMember: (member: Profile) => void;
}

export const SkillMatrixView: React.FC<SkillMatrixViewProps> = ({
  profiles,
  onInspectMember,
}) => {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'all' | 'expert' | 'learning'>('all');

  const approved = useMemo(
    () => profiles.filter((p) => p.status === 'approved'),
    [profiles]
  );

  // Learning Squads: skills 2+ members are currently learning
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
        m.role_title.toLowerCase().includes(q);
      const expertMatch = m.expert_skills.some((s) => s.toLowerCase().includes(q));
      const learnMatch = m.learning_skills.some((s) => s.toLowerCase().includes(q));
      if (mode === 'expert') return nameMatch || expertMatch;
      if (mode === 'learning') return nameMatch || learnMatch;
      return nameMatch || expertMatch || learnMatch;
    });
  }, [approved, query, mode]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Skills & Learning Radar
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Discover who is an expert in any stack and who is currently learning it.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(['all', 'expert', 'learning'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setMode(tab)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold capitalize transition ${
                mode === tab
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {tab === 'all' ? 'All' : tab === 'expert' ? 'Expert At' : 'Learning'}
            </button>
          ))}
        </div>
      </div>

      {/* Search */}
      <div className="vantage-card flex items-center gap-3 rounded-2xl px-4 py-3">
        <Search className="h-4 w-4 text-[var(--text-muted)]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by skill, technology, or member name (e.g. Rust, TypeScript, Figma)..."
          className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
        />
      </div>

      {/* Learning Together Squads */}
      {learningSquads.length > 0 && (
        <div className="vantage-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-bright)]">
            <Users className="h-3.5 w-3.5" />
            Learning Together Squads
          </div>
          <div className="flex flex-wrap gap-3">
            {learningSquads.map(([skill, members]) => (
              <button
                key={skill}
                onClick={() => {
                  setMode('learning');
                  setQuery(skill);
                }}
                className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-2.5 text-left hover:border-[var(--border-strong)] transition"
              >
                <p className="text-sm font-semibold">{skill}</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {members.map((m) => m.full_name.split(' ')[0]).join(', ')} ({members.length})
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Member Skill Cards */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map((member) => (
          <div
            key={member.id}
            onClick={() => onInspectMember(member)}
            className="vantage-card cursor-pointer rounded-3xl p-6 space-y-4 hover:border-[var(--border-strong)] transition"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold">{member.full_name}</h3>
                <p className="text-xs text-[var(--text-muted)]">{member.role_title}</p>
              </div>
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-bright)]">
                {member.availability}
              </span>
            </div>

            <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
              {member.bio || 'No bio added yet.'}
            </p>

            <div className="space-y-2.5 pt-1">
              <div>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  <Sparkles className="h-3 w-3 text-[var(--accent-bright)]" />
                  Expert At
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {member.expert_skills.length > 0 ? (
                    member.expert_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-bright)]"
                      >
                        {s}
                        {member.skill_levels[s] ? ` · ${member.skill_levels[s]}` : ''}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">None listed</span>
                  )}
                </div>
              </div>

              <div>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  <BookOpen className="h-3 w-3 text-emerald-500" />
                  Currently Learning
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {member.learning_skills.length > 0 ? (
                    member.learning_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">None listed</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
