import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  Check,
  ExternalLink,
  FolderGit2,
  Hash,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ENABLE_CHAT } from '../lib/supabase';
import { VantageLogo } from './VantageLogo';
import {
  calculateProjectContributions,
  calculateProjectProgress,
} from '../lib/contribution';
import { getRoleDisplayLabel } from '../lib/syncEngine';
import { getAvatarStyle, VANTAGE_AVATARS } from '../utils/avatars';
import type {
  AvailabilityStatus,
  ChatMessage,
  ChatRoomTarget,
  ContributionOverride,
  IdeaChannel,
  PastProjectEntry,
  Profile,
  Project,
  ProjectMember,
  ProjectTask,
  SkillLevel,
} from '../types/vantage';

interface MyProfileViewProps {
  profile: Profile;
  profiles: Profile[];
  projects: Project[];
  projectMembers?: ProjectMember[];
  tasks: ProjectTask[];
  overrides: ContributionOverride[];
  channels: IdeaChannel[];
  messages: ChatMessage[];
  readTimestamps: Record<string, string>;
  onSave: (updates: Partial<Profile>) => Promise<void>;
  onOpenChatRoom: (target: ChatRoomTarget) => void;
  onOpenProjects: (projectId?: string) => void;
  onInspectMember: (member: Profile) => void;
}

const AVAILABILITIES: AvailabilityStatus[] = [
  'Building',
  'Open to Collab',
  'Deep Focus',
  'Mentoring',
];

const LEVELS: SkillLevel[] = ['Learning', 'Proficient', 'Expert', 'Architect'];

const LEVEL_PCT: Record<SkillLevel, number> = {
  Learning: 30,
  Proficient: 62,
  Expert: 85,
  Architect: 100,
};

export const MyProfileView: React.FC<MyProfileViewProps> = ({
  profile,
  profiles,
  projects,
  projectMembers = [],
  tasks,
  overrides,
  channels,
  messages,
  readTimestamps,
  onSave,
  onOpenChatRoom,
  onOpenProjects,
  onInspectMember,
}) => {
  const [editOpen, setEditOpen] = useState(false);

  // Edit Drawer State
  const [fullName, setFullName] = useState(profile.full_name);
  const [roleTitle, setRoleTitle] = useState(profile.role_title);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? 'glacier');
  const [availability, setAvailability] = useState<AvailabilityStatus>(
    profile.availability
  );
  const [githubUrl, setGithubUrl] = useState(profile.github_url ?? '');
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedin_url ?? '');
  const [portfolioUrl, setPortfolioUrl] = useState(profile.portfolio_url ?? '');
  const [contactLink, setContactLink] = useState(profile.contact_link ?? '');
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [expertSkills, setExpertSkills] = useState<string[]>(profile.expert_skills);
  const [learningSkills, setLearningSkills] = useState<string[]>(
    profile.learning_skills
  );
  const [skillLevels, setSkillLevels] = useState<Record<string, SkillLevel>>(
    profile.skill_levels
  );
  const [pastProjects, setPastProjects] = useState<PastProjectEntry[]>(
    profile.past_projects ?? []
  );

  const [newExpert, setNewExpert] = useState('');
  const [newLearning, setNewLearning] = useState('');
  const [pastName, setPastName] = useState('');
  const [pastRole, setPastRole] = useState('');
  const [pastOutcome, setPastOutcome] = useState('');
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setFullName(profile.full_name);
    setRoleTitle(profile.role_title);
    setBio(profile.bio);
    setAvatarUrl(profile.avatar_url ?? 'glacier');
    setAvailability(profile.availability);
    setGithubUrl(profile.github_url ?? '');
    setLinkedinUrl(profile.linkedin_url ?? '');
    setPortfolioUrl(profile.portfolio_url ?? '');
    setContactLink(profile.contact_link ?? '');
    setPhone(profile.phone ?? '');
    setExpertSkills(profile.expert_skills);
    setLearningSkills(profile.learning_skills);
    setSkillLevels(profile.skill_levels);
    setPastProjects(profile.past_projects ?? []);
  }, [profile]);

  // Projects where member is lead, creator, team member, or has assigned tasks
  const myProjects = useMemo(() => {
    const taskProjIds = new Set(
      tasks.filter((t) => t.assigned_to === profile.id).map((t) => t.project_id)
    );
    const memberProjIds = new Set(
      projectMembers.filter((pm) => pm.profile_id === profile.id).map((pm) => pm.project_id)
    );
    return projects.filter(
      (p) =>
        (p.approval_status ?? 'approved') === 'approved' &&
        (p.lead_id === profile.id ||
          p.created_by === profile.id ||
          taskProjIds.has(p.id) ||
          memberProjIds.has(p.id))
    );
  }, [projects, projectMembers, tasks, profile.id]);

  // Channel unread summaries for quick outward jump
  const channelPreviews = useMemo(() => {
    return channels.slice(0, 4).map((ch) => {
      const roomKey = `channel:${ch.id}`;
      const lastRead = readTimestamps[roomKey] ?? '';
      const chMsgs = messages.filter(
        (m) => m.channel_id === ch.id && !m.recipient_id
      );
      const unread = chMsgs.filter(
        (m) => m.author_id !== profile.id && (!lastRead || m.created_at > lastRead)
      ).length;
      const latest = chMsgs[chMsgs.length - 1];
      return { channel: ch, unread, latest };
    });
  }, [channels, messages, readTimestamps, profile.id]);

  const peers = useMemo(
    () =>
      profiles
        .filter((p) => p.status === 'approved' && p.id !== profile.id)
        .slice(0, 4),
    [profiles, profile.id]
  );

  const cycleAvailability = async () => {
    const idx = AVAILABILITIES.indexOf(profile.availability);
    const next = AVAILABILITIES[(idx + 1) % AVAILABILITIES.length];
    setAvailability(next);
    await onSave({ availability: next });
  };

  const addExpertSkill = () => {
    const val = newExpert.trim();
    if (!val || expertSkills.includes(val)) return;
    setExpertSkills([...expertSkills, val]);
    setSkillLevels({ ...skillLevels, [val]: 'Expert' });
    setNewExpert('');
  };

  const addLearningSkill = () => {
    const val = newLearning.trim();
    if (!val || learningSkills.includes(val)) return;
    setLearningSkills([...learningSkills, val]);
    setSkillLevels({ ...skillLevels, [val]: 'Learning' });
    setNewLearning('');
  };

  const addPastProject = () => {
    if (!pastName.trim()) return;
    setPastProjects([
      ...pastProjects,
      {
        id: `pp-${Date.now()}`,
        name: pastName.trim(),
        role: pastRole.trim() || 'Contributor',
        outcome: pastOutcome.trim() || 'Shipped',
      },
    ]);
    setPastName('');
    setPastRole('');
    setPastOutcome('');
  };

  const handleSave = async () => {
    await onSave({
      full_name: fullName.trim() || profile.full_name,
      role_title: roleTitle.trim() || 'Builder',
      bio,
      avatar_url: avatarUrl,
      availability,
      github_url: githubUrl,
      linkedin_url: linkedinUrl,
      portfolio_url: portfolioUrl,
      contact_link: contactLink.trim(),
      phone: phone.trim(),
      expert_skills: expertSkills,
      learning_skills: learningSkills,
      skill_levels: skillLevels,
      past_projects: pastProjects,
    });
    setSavedFlash(true);
    setEditOpen(false);
    setTimeout(() => setSavedFlash(false), 2200);
  };

  const avatarStyle = getAvatarStyle(profile.avatar_url);
  const isCustomHttpAvatar = Boolean(
    profile.avatar_url && profile.avatar_url.startsWith('http')
  );
  const completenessPct = Math.min(
    100,
    Math.round(
      ((profile.bio ? 25 : 0) +
        (profile.expert_skills.length > 0 ? 25 : 0) +
        (profile.learning_skills.length > 0 ? 25 : 0) +
        (myProjects.length > 0 || profile.past_projects.length > 0 ? 25 : 0))
    )
  );
  const ringR = 34;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - completenessPct / 100);

  return (
    <div className="space-y-6">
      {/* Editorial Hero Card */}
      <section className="vantage-card rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start gap-4 sm:gap-5">
          <div className="relative shrink-0">
            {profile.is_admin || profile.global_role === 'founder' ? (
              isCustomHttpAvatar ? (
                <>
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name}
                    className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover shadow-md border border-[var(--border-strong)]"
                  />
                  <span
                    title="Vantage Founder"
                    className="absolute -bottom-1.5 -right-1.5 h-7 w-7 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-md flex items-center justify-center"
                  >
                    <VantageLogo size={18} />
                  </span>
                </>
              ) : (
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl flex items-center justify-center shadow-md border border-[var(--border-strong)] bg-[var(--accent-soft)] relative overflow-hidden">
                  <VantageLogo size={42} />
                </div>
              )
            ) : isCustomHttpAvatar ? (
              <>
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover shadow-md border border-[var(--border)]"
                />
                <span
                  title={profile.availability}
                  className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-[var(--bg-base)] bg-emerald-500"
                />
              </>
            ) : (
              <>
                <div
                  className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl flex items-center justify-center font-display text-2xl sm:text-3xl font-extrabold shadow-md border border-[var(--border)] relative overflow-hidden"
                  style={{ backgroundColor: avatarStyle.bg, color: avatarStyle.fg }}
                >
                  <span
                    className="absolute -bottom-3 -right-3 h-10 w-10 rounded-full opacity-40"
                    style={{ backgroundColor: avatarStyle.accent }}
                  />
                  <span className="relative z-10">
                    {profile.full_name.charAt(0).toUpperCase()}
                  </span>
                </div>
                <span
                  title={profile.availability}
                  className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-[var(--bg-base)] bg-emerald-500"
                />
              </>
            )}
          </div>

          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
                {profile.full_name}
              </h1>
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-bright)]">
                {getRoleDisplayLabel(profile.global_role, profile.is_admin)}
              </span>
              {savedFlash && (
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-semibold"
                  style={{ color: 'var(--success)' }}
                >
                  <Check className="h-3 w-3" /> Saved
                </span>
              )}
            </div>
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              {profile.role_title} · <span className="text-[var(--text-muted)]">{profile.email}</span>
            </p>
            <p className="text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed pt-1">
              {profile.bio || 'Add a short bio so community members know what you build.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Availability status"
            className="flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-1"
          >
            {AVAILABILITIES.map((status) => {
              const selected = profile.availability === status;
              return (
                <button
                  key={status}
                  onClick={() => {
                    setAvailability(status);
                    void onSave({ availability: status });
                  }}
                  aria-pressed={selected}
                  className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold ${
                    selected
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]'
                  }`}
                >
                  {status}
                </button>
              );
            })}
          </div>

          {/* SVG Impact & Profile Momentum Ring */}
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2">
            <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
              <svg className="w-11 h-11 -rotate-90" viewBox="0 0 80 80">
                <circle
                  cx="40"
                  cy="40"
                  r={ringR}
                  fill="none"
                  stroke="var(--bg-subtle)"
                  strokeWidth="7"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={ringR}
                  fill="none"
                  stroke="var(--accent-bright)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <span className="absolute text-[10px] font-bold tabular-nums">
                {completenessPct}%
              </span>
            </div>
            <div>
              <p className="text-xs font-bold tabular-nums flex items-center gap-1">
                <Award className="h-3.5 w-3.5 text-[var(--accent-bright)]" />
                {profile.impact_score} Impact
              </p>
              <p className="text-[10px] text-[var(--text-muted)]">Profile Strength</p>
            </div>
          </div>

          <button
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)] hover:opacity-95"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Profile
          </button>
        </div>
      </section>

      {/* Bento Hub Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left 7 cols: Skills + Projects */}
        <div className="lg:col-span-7 space-y-6">
          {/* Skills & Learning Showcase */}
          <div className="vantage-card rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent-bright)]" />
                Specialties & Learning Radar
              </h2>
              <button
                onClick={() => setEditOpen(true)}
                className="text-xs font-semibold text-[var(--accent-bright)] hover:underline"
              >
                + Manage skills
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Expert At
                </p>
                {profile.expert_skills.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No expert skills added yet.</p>
                ) : (
                  profile.expert_skills.map((skill) => {
                    const lvl = profile.skill_levels[skill] ?? 'Expert';
                    return (
                      <div
                        key={skill}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>{skill}</span>
                          <span className="text-[11px] text-[var(--accent-bright)]">{lvl}</span>
                        </div>
                        <div className="h-1 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent-bright)]"
                            style={{ width: `${LEVEL_PCT[lvl]}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-emerald-500" />
                  Currently Learning
                </p>
                <div className="flex flex-wrap gap-2">
                  {profile.learning_skills.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">No learning goals yet.</p>
                  ) : (
                    profile.learning_skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium"
                      >
                        {skill}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* My Active Projects & Contributions */}
          <div className="vantage-card rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <FolderGit2 className="h-4 w-4 text-[var(--accent-bright)]" />
                My Projects & Contributions
              </h2>
              <button
                onClick={() => onOpenProjects()}
                className="text-xs font-semibold text-[var(--accent-bright)] hover:underline"
              >
                All projects
              </button>
            </div>

            {myProjects.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Not assigned to any active projects yet. Explore Projects to join one!
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {myProjects.map((proj) => {
                  const pct = calculateProjectProgress(tasks, proj.id);
                  const contribs = calculateProjectContributions(
                    tasks,
                    profiles,
                    overrides,
                    proj.id
                  );
                  const myShare = contribs.find((c) => c.userId === profile.id)?.finalPct ?? 0;
                  const membership = projectMembers.find(
                    (pm) => pm.project_id === proj.id && pm.profile_id === profile.id
                  );
                  const roleLabel =
                    membership?.role === 'project_lead' || proj.lead_id === profile.id
                      ? 'Project Lead'
                      : membership?.role === 'viewer'
                        ? 'Viewer'
                        : membership
                          ? 'Team Member'
                          : 'Contributor';
                  return (
                    <button
                      key={proj.id}
                      onClick={() => onOpenProjects(proj.id)}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 text-left hover:border-[var(--border-strong)] transition space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold">{proj.title}</p>
                        <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-bright)] tabular-nums">
                          {pct}%
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)] line-clamp-1">
                        {proj.tagline}
                      </p>
                      <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
                        <span>{roleLabel} · {myShare}%</span>
                        <span className="uppercase">{proj.status.replace('_', ' ')}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Past Shipped Work */}
            {profile.past_projects?.length > 0 && (
              <div className="pt-2 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                  <Briefcase className="h-3.5 w-3.5" />
                  Previously Shipped
                </p>
                <div className="space-y-2">
                  {profile.past_projects.map((pp) => (
                    <div
                      key={pp.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-bold">
                          {pp.name}{' '}
                          <span className="font-normal text-[var(--text-muted)]">· {pp.role}</span>
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">{pp.outcome}</p>
                      </div>
                      {pp.url && (
                        <a
                          href={pp.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[var(--accent-bright)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right 5 cols: Conversations + Links + Peers */}
        <div className="lg:col-span-5 space-y-6">
          {/* Active Conversations (hidden when Chat is disabled) */}
          {ENABLE_CHAT && (
            <div className="vantage-card rounded-3xl p-6 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[var(--accent-bright)]" />
                  Jump Into Chat
                </h2>
                <button
                  onClick={() => onOpenChatRoom({ kind: 'channel', channelId: channels[0]?.id ?? '' })}
                  className="text-xs font-semibold text-[var(--accent-bright)] hover:underline"
                >
                  Open Chat
                </button>
              </div>
              <div className="space-y-2">
                {channelPreviews.map(({ channel, unread, latest }) => (
                  <button
                    key={channel.id}
                    onClick={() =>
                      onOpenChatRoom({ kind: 'channel', channelId: channel.id })
                    }
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left hover:border-[var(--border-strong)] transition"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold flex items-center gap-1">
                        <Hash className="h-3 w-3 text-[var(--accent-bright)]" />
                        {channel.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {latest?.content ?? channel.description}
                      </p>
                    </div>
                    {unread > 0 && (
                      <span className="rounded-full bg-blue-500 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums shrink-0">
                        {unread}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Links & Direct Contact */}
          {(profile.contact_link ||
            profile.phone ||
            profile.github_url ||
            profile.linkedin_url ||
            profile.portfolio_url) && (
            <div className="vantage-card rounded-3xl p-5 flex flex-wrap gap-2">
              {profile.contact_link && (
                <a
                  href={profile.contact_link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-strong)] px-3 py-2 text-xs font-semibold text-[var(--accent-bright)] hover:opacity-90"
                >
                  <MessageSquare className="h-3 w-3" /> Message Link <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {profile.phone && (
                <a
                  href={`tel:${profile.phone.replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold hover:border-[var(--border-strong)]"
                >
                  <Phone className="h-3 w-3" /> {profile.phone}
                </a>
              )}
              {profile.github_url && (
                <a
                  href={profile.github_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold hover:border-[var(--border-strong)]"
                >
                  GitHub <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {profile.linkedin_url && (
                <a
                  href={profile.linkedin_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold hover:border-[var(--border-strong)]"
                >
                  LinkedIn <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {profile.portfolio_url && (
                <a
                  href={profile.portfolio_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold hover:border-[var(--border-strong)]"
                >
                  Portfolio <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {/* Community Peers */}
          <div className="vantage-card rounded-3xl p-6 space-y-3">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--accent-bright)]" />
              Community Peers
            </h2>
            <div className="space-y-2">
              {peers.map((peer) => (
                <div
                  key={peer.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5"
                >
                  <button
                    onClick={() => onInspectMember(peer)}
                    className="text-left min-w-0 flex-1"
                  >
                    <p className="text-xs font-bold truncate hover:underline">
                      {peer.full_name}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {peer.role_title}
                    </p>
                  </button>
                  {ENABLE_CHAT && (
                    <button
                      onClick={() => onOpenChatRoom({ kind: 'dm', peerId: peer.id })}
                      className="rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent-bright)] hover:opacity-90"
                    >
                      Message
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Profile Slide-Over Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-end bg-black/50 backdrop-blur-sm"
          onClick={() => setEditOpen(false)}
        >
          <div
            className="vantage-card h-full w-full max-w-xl overflow-y-auto p-6 space-y-5 rounded-none sm:rounded-l-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h2 className="font-display text-lg font-extrabold">Edit Profile</h2>
              <button
                onClick={() => setEditOpen(false)}
                aria-label="Close edit profile"
                className="rounded-lg p-1.5 hover:bg-[var(--accent-soft)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-semibold">
                <span className="text-[var(--text-muted)]">Full Name</span>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span className="text-[var(--text-muted)]">Role Title</span>
                <input
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-semibold">
              <span className="text-[var(--text-muted)]">Bio</span>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                Choose Avatar Style
              </span>
              <div className="flex flex-wrap gap-2">
                {VANTAGE_AVATARS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setAvatarUrl(av.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition flex items-center gap-2 ${
                      avatarUrl === av.id
                        ? 'border-[var(--border-strong)] ring-2 ring-[var(--accent-bright)]'
                        : 'border-[var(--border)]'
                    }`}
                    style={{ backgroundColor: av.bg, color: av.fg }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: av.accent }}
                    />
                    {av.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-semibold">
                <span className="text-[var(--text-muted)]">Availability</span>
                <select
                  value={availability}
                  onChange={(e) =>
                    setAvailability(e.target.value as AvailabilityStatus)
                  }
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                >
                  {AVAILABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span className="text-[var(--text-muted)]">GitHub URL</span>
                <input
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/..."
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span className="text-[var(--text-muted)]">LinkedIn URL</span>
                <input
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span className="text-[var(--text-muted)]">Portfolio URL</span>
                <input
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span className="text-[var(--text-muted)]">Message / WhatsApp Link (preferred)</span>
                <input
                  value={contactLink}
                  onChange={(e) => setContactLink(e.target.value)}
                  placeholder="https://wa.me/qr/GDXUWWFOOCPSO1"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span className="text-[var(--text-muted)]">Phone Number (for direct call)</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                />
              </label>
            </div>

            {/* Expert Skills */}
            <div className="space-y-2">
              <p className="text-xs font-bold">Expert At</p>
              <div className="flex gap-2">
                <input
                  value={newExpert}
                  onChange={(e) => setNewExpert(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addExpertSkill())}
                  placeholder="Add expert skill"
                  className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={addExpertSkill}
                  className="rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-1.5">
                {expertSkills.map((skill) => (
                  <div
                    key={skill}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5"
                  >
                    <span className="text-xs font-semibold">{skill}</span>
                    <div className="flex items-center gap-2">
                      <select
                        value={skillLevels[skill] ?? 'Expert'}
                        onChange={(e) =>
                          setSkillLevels({
                            ...skillLevels,
                            [skill]: e.target.value as SkillLevel,
                          })
                        }
                        className="rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-[11px]"
                      >
                        {LEVELS.map((l) => (
                          <option key={l}>{l}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setExpertSkills(expertSkills.filter((s) => s !== skill))
                        }
                        className="text-[var(--text-muted)] hover:text-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Learning Skills */}
            <div className="space-y-2">
              <p className="text-xs font-bold">Currently Learning</p>
              <div className="flex gap-2">
                <input
                  value={newLearning}
                  onChange={(e) => setNewLearning(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && (e.preventDefault(), addLearningSkill())
                  }
                  placeholder="Add learning goal"
                  className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={addLearningSkill}
                  className="rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {learningSkills.map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs"
                  >
                    {skill}
                    <button
                      type="button"
                      onClick={() =>
                        setLearningSkills(learningSkills.filter((s) => s !== skill))
                      }
                      className="text-[var(--text-muted)] hover:text-rose-500"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Past Projects */}
            <div className="space-y-2">
              <p className="text-xs font-bold">Past Projects</p>
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={pastName}
                  onChange={(e) => setPastName(e.target.value)}
                  placeholder="Name"
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs outline-none"
                />
                <input
                  value={pastRole}
                  onChange={(e) => setPastRole(e.target.value)}
                  placeholder="Role"
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs outline-none"
                />
                <div className="flex gap-1">
                  <input
                    value={pastOutcome}
                    onChange={(e) => setPastOutcome(e.target.value)}
                    placeholder="Outcome"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs outline-none"
                  />
                  <button
                    type="button"
                    onClick={addPastProject}
                    className="rounded-xl bg-[var(--accent)] px-2.5 py-2 text-xs font-semibold text-[var(--accent-fg)]"
                  >
                    +
                  </button>
                </div>
              </div>
              {pastProjects.map((pp) => (
                <div
                  key={pp.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                >
                  <span>
                    <strong>{pp.name}</strong> · {pp.role}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPastProjects(pastProjects.filter((x) => x.id !== pp.id))
                    }
                    className="text-[var(--text-muted)] hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface MemberProfileModalProps {
  member: Profile | null;
  onClose: () => void;
  onMessageMember?: (memberId: string) => void;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({
  member,
  onClose,
  onMessageMember,
}) => {
  if (!member) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="vantage-card w-full max-w-lg rounded-3xl p-6 space-y-5 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-extrabold">{member.full_name}</h2>
            <p className="text-xs text-[var(--text-muted)]">
              {member.role_title} · {member.availability}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close member profile"
            className="rounded-lg p-1.5 hover:bg-[var(--accent-soft)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {member.bio || 'No bio added yet.'}
        </p>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Expert At
          </p>
          <div className="flex flex-wrap gap-1.5">
            {member.expert_skills.map((s) => (
              <span
                key={s}
                className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-bright)]"
              >
                {s} {member.skill_levels[s] ? `· ${member.skill_levels[s]}` : ''}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Currently Learning
          </p>
          <div className="flex flex-wrap gap-1.5">
            {member.learning_skills.map((s) => (
              <span
                key={s}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium"
              >
                {s}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
          <div className="flex gap-2">
            {member.github_url && (
              <a
                href={member.github_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
              >
                GitHub <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {member.portfolio_url && (
              <a
                href={member.portfolio_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
              >
                Portfolio <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {member.phone && (
              <a
                href={`tel:${member.phone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--accent-soft)]"
              >
                <Phone className="h-3.5 w-3.5 text-emerald-500" /> Call
              </a>
            )}
            {member.contact_link ? (
              <a
                href={
                  /^https?:\/\//i.test(member.contact_link.trim())
                    ? member.contact_link.trim()
                    : `https://${member.contact_link.trim()}`
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onClose()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                <MessageSquare className="h-3.5 w-3.5" /> Message
              </a>
            ) : ENABLE_CHAT && onMessageMember ? (
              <button
                onClick={() => {
                  onMessageMember(member.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                <MessageSquare className="h-3.5 w-3.5" /> Message
              </button>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">
                No message link added
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
