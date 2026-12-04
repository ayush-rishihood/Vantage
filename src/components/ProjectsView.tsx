import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowBigUp,
  CheckCircle2,
  Circle,
  ExternalLink,
  GitBranch,
  Globe,
  Lightbulb,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Rocket,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ENABLE_CHAT } from '../lib/supabase';
import { ConfirmDialog } from './ui/ConfirmDialog';
import {
  calculateProjectContributions,
  calculateProjectProgress,
} from '../lib/contribution';
import type {
  ContributionOverride,
  Idea,
  IdeaChannel,
  Profile,
  Project,
  ProjectJoinRequest,
  ProjectMember,
  ProjectMemberRole,
  ProjectStatus,
  ProjectTask,
  ProjectTaskUpdate,
  TaskPhase,
  TaskRoleType,
} from '../types/vantage';

interface ProjectsViewProps {
  projects: Project[];
  projectMembers?: ProjectMember[];
  projectJoinRequests?: ProjectJoinRequest[];
  tasks: ProjectTask[];
  profiles: Profile[];
  overrides: ContributionOverride[];
  ideas: Idea[];
  channels: IdeaChannel[];
  currentUserId: string;
  isAdmin: boolean;
  canModerate?: boolean;
  initialProjectId?: string;
  onCreateProject: (input: {
    title: string;
    tagline: string;
    description: string;
    is_public?: boolean;
    live_url?: string;
    repo_url?: string;
    tech_stack: string[];
  }) => Promise<unknown>;
  onReviewProjectProposal?: (
    projectId: string,
    decision: 'approved' | 'rejected',
    isPublic?: boolean
  ) => Promise<void>;
  onUpdateProject?: (
    projectId: string,
    updates: {
      title?: string;
      tagline?: string;
      description?: string;
      status?: ProjectStatus;
      is_public?: boolean;
      live_url?: string;
      repo_url?: string;
      tech_stack?: string[];
    }
  ) => Promise<boolean>;
  onDeleteProject?: (projectId: string) => Promise<boolean>;
  onSetProjectMemberRole?: (
    projectId: string,
    profileId: string,
    role: ProjectMemberRole
  ) => Promise<void>;
  onRemoveProjectMember?: (projectId: string, profileId: string) => Promise<void>;
  onRequestProjectJoin?: (projectId: string, note?: string) => Promise<void>;
  onReviewProjectJoinRequest?: (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => Promise<void>;
  onAddTask: (input: {
    project_id: string;
    phase: TaskPhase;
    title: string;
    weight: 1 | 2 | 3 | 4 | 5;
    role_type: TaskRoleType;
    assigned_to: string | null;
    is_launch_critical: boolean;
  }) => Promise<void>;
  onUpdateTask?: (taskId: string, updates: ProjectTaskUpdate) => Promise<void>;
  onDeleteTask?: (taskId: string) => Promise<void>;
  onToggleTask: (taskId: string) => Promise<void>;
  onVerifyTask: (taskId: string) => Promise<void>;
  onSetOverride: (
    projectId: string,
    userId: string,
    overridePct: number,
    note: string
  ) => Promise<void>;
  onCreateIdea: (input: {
    channel_id: string;
    title: string;
    problem: string;
    solution: string;
    tech_stack: string[];
  }) => Promise<unknown>;
  onDeleteIdea?: (ideaId: string) => Promise<boolean>;
  onToggleUpvote: (ideaId: string) => Promise<void>;
  onPromoteIdea: (idea: Idea) => Promise<unknown>;
  onDiscussIdeaInChat: (idea: Idea) => void;
  onInspectMember: (member: Profile) => void;
}

const PHASES: TaskPhase[] = [
  'Architecture',
  'Core Build',
  'Design & UX',
  'QA & Launch',
];
const ROLES: TaskRoleType[] = [
  'Owner / Lead',
  'Core Contributor',
  'Reviewer / QA',
  'Design / Docs',
];

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  projectMembers = [],
  projectJoinRequests = [],
  tasks,
  profiles,
  overrides,
  ideas,
  channels,
  currentUserId,
  isAdmin,
  canModerate = isAdmin,
  initialProjectId,
  onCreateProject,
  onReviewProjectProposal,
  onUpdateProject,
  onDeleteProject,
  onSetProjectMemberRole,
  onRemoveProjectMember,
  onRequestProjectJoin,
  onReviewProjectJoinRequest,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onToggleTask,
  onVerifyTask,
  onSetOverride,
  onCreateIdea,
  onDeleteIdea,
  onToggleUpvote,
  onPromoteIdea,
  onDiscussIdeaInChat,
  onInspectMember,
}) => {
  const [subView, setSubView] = useState<'projects' | 'ideas'>('projects');
  const [selectedId, setSelectedId] = useState<string>(
    initialProjectId || projects[0]?.id || ''
  );

  useEffect(() => {
    if (initialProjectId) {
      setSelectedId(initialProjectId);
      setSubView('projects');
    }
  }, [initialProjectId]);
  const [phaseFilter, setPhaseFilter] = useState<'All' | TaskPhase>('All');

  const [showNewProject, setShowNewProject] = useState(false);
  const [showNewTask, setShowNewTask] = useState(false);
  const [showNewIdea, setShowNewIdea] = useState(false);

  // New project form
  const [pTitle, setPTitle] = useState('');
  const [pTagline, setPTagline] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pLive, setPLive] = useState('');
  const [pRepo, setPRepo] = useState('');
  const [pStack, setPStack] = useState('TypeScript, React, Supabase');
  const [pIsPublic, setPIsPublic] = useState(true);
  const [pLeadId, setPLeadId] = useState('');

  // Edit / Delete project (Founder/Admin only)
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [eTitle, setETitle] = useState('');
  const [eTagline, setETagline] = useState('');
  const [eDesc, setEDesc] = useState('');
  const [eStatus, setEStatus] = useState<ProjectStatus>('in_progress');
  const [eIsPublic, setEIsPublic] = useState(true);
  const [eLive, setELive] = useState('');
  const [eRepo, setERepo] = useState('');
  const [eStack, setEStack] = useState('');
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);
  const [deletingIdea, setDeletingIdea] = useState<Idea | null>(null);

  // Edit / Delete milestone (Founder/Admin or Project Lead only)
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);
  const [etTitle, setEtTitle] = useState('');
  const [etPhase, setEtPhase] = useState<TaskPhase>('Core Build');
  const [etWeight, setEtWeight] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [etRole, setEtRole] = useState<TaskRoleType>('Core Contributor');
  const [etAssignee, setEtAssignee] = useState<string>('');
  const [etCritical, setEtCritical] = useState(false);
  const [etDone, setEtDone] = useState(false);
  const [deletingTask, setDeletingTask] = useState<ProjectTask | null>(null);

  // Project team & join requests
  const [joinNote, setJoinNote] = useState('');
  const [addMemberId, setAddMemberId] = useState('');
  const [addMemberRole, setAddMemberRole] = useState<ProjectMemberRole>('builder');

  // New task form
  const [tTitle, setTTitle] = useState('');
  const [tPhase, setTPhase] = useState<TaskPhase>('Core Build');
  const [tWeight, setTWeight] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [tRole, setTRole] = useState<TaskRoleType>('Core Contributor');
  const [tAssignee, setTAssignee] = useState<string>('');
  const [tCritical, setTCritical] = useState(false);

  // New idea form
  const [iTitle, setITitle] = useState('');
  const [iProblem, setIProblem] = useState('');
  const [iSolution, setISolution] = useState('');
  const [iStack, setIStack] = useState('React, Supabase, TypeScript');
  const [iChannelId, setIChannelId] = useState(channels[0]?.id ?? '');

  // Admin override editor
  const [editingOverrideUser, setEditingOverrideUser] = useState<string | null>(null);
  const [overrideVal, setOverrideVal] = useState<number>(25);
  const [overrideNote, setOverrideNote] = useState<string>('');

  const approvedMembers = useMemo(
    () => profiles.filter((p) => p.status === 'approved'),
    [profiles]
  );

  const approvedProjects = useMemo(
    () => projects.filter((p) => (p.approval_status ?? 'approved') === 'approved'),
    [projects]
  );

  const pendingProjects = useMemo(
    () => projects.filter((p) => p.approval_status === 'pending'),
    [projects]
  );

  const myPendingProjects = useMemo(
    () => pendingProjects.filter((p) => p.created_by === currentUserId),
    [pendingProjects, currentUserId]
  );

  const activeProject =
    approvedProjects.find((p) => p.id === selectedId) ?? approvedProjects[0] ?? null;

  const projectTasks = useMemo(() => {
    if (!activeProject) return [];
    return tasks.filter(
      (t) =>
        t.project_id === activeProject.id &&
        (phaseFilter === 'All' || t.phase === phaseFilter)
    );
  }, [tasks, activeProject, phaseFilter]);

  const progress = activeProject
    ? calculateProjectProgress(tasks, activeProject.id)
    : 0;

  const contributions = useMemo(
    () =>
      activeProject
        ? calculateProjectContributions(tasks, profiles, overrides, activeProject.id)
        : [],
    [activeProject, tasks, profiles, overrides]
  );

  const suggestedBuilders = useMemo(() => {
    if (!activeProject) return [];
    const stackLower = activeProject.tech_stack.map((s) => s.toLowerCase());
    return approvedMembers
      .map((m) => {
        const matches = [...m.expert_skills, ...m.learning_skills].filter((s) =>
          stackLower.includes(s.toLowerCase())
        );
        return { member: m, matches };
      })
      .filter((x) => x.matches.length > 0)
      .sort((a, b) => b.matches.length - a.matches.length)
      .slice(0, 4);
  }, [activeProject, approvedMembers]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pTitle.trim()) return;
    const created = (await onCreateProject({
      title: pTitle.trim(),
      tagline: pTagline.trim(),
      description: pDesc.trim(),
      is_public: pIsPublic,
      live_url: pLive.trim(),
      repo_url: pRepo.trim(),
      tech_stack: pStack
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    })) as Project | null | undefined;
    if (created?.id && pLeadId && onSetProjectMemberRole) {
      await onSetProjectMemberRole(created.id, pLeadId, 'project_lead');
    }
    setPTitle('');
    setPTagline('');
    setPDesc('');
    setPLive('');
    setPRepo('');
    setPIsPublic(true);
    setPLeadId('');
    setShowNewProject(false);
  };

  const activeProjectMembers = useMemo(
    () =>
      activeProject
        ? projectMembers.filter((pm) => pm.project_id === activeProject.id)
        : [],
    [projectMembers, activeProject]
  );

  const activePendingRequests = useMemo(
    () =>
      activeProject
        ? projectJoinRequests.filter(
            (r) => r.project_id === activeProject.id && r.status === 'pending'
          )
        : [],
    [projectJoinRequests, activeProject]
  );

  const myProjectMembership = useMemo(
    () => activeProjectMembers.find((pm) => pm.profile_id === currentUserId) ?? null,
    [activeProjectMembers, currentUserId]
  );

  const myJoinRequest = useMemo(
    () =>
      activeProject
        ? projectJoinRequests.find(
            (r) => r.project_id === activeProject.id && r.profile_id === currentUserId
          ) ?? null
        : null,
    [projectJoinRequests, activeProject, currentUserId]
  );

  const isOpenProject = activeProject?.is_public !== false;
  const isProjectLead = Boolean(isAdmin || myProjectMembership?.role === 'project_lead');
  const canViewDetails = Boolean(isAdmin || isOpenProject || myProjectMembership);
  const canParticipate = Boolean(
    isAdmin || isOpenProject || (myProjectMembership && myProjectMembership.role !== 'viewer')
  );
  const canAssignTasks = Boolean(isAdmin || isProjectLead || isOpenProject);

  const nonMemberApproved = useMemo(() => {
    const memberIds = new Set(activeProjectMembers.map((pm) => pm.profile_id));
    return approvedMembers.filter((m) => !memberIds.has(m.id));
  }, [approvedMembers, activeProjectMembers]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !tTitle.trim()) return;
    await onAddTask({
      project_id: activeProject.id,
      phase: tPhase,
      title: tTitle.trim(),
      weight: tWeight,
      role_type: tRole,
      assigned_to: tAssignee || null,
      is_launch_critical: tCritical,
    });
    setTTitle('');
    setTAssignee('');
    setTCritical(false);
    setShowNewTask(false);
  };

  const handleCreateIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!iTitle.trim()) return;
    await onCreateIdea({
      channel_id: iChannelId || channels[0]?.id || '',
      title: iTitle.trim(),
      problem: iProblem.trim(),
      solution: iSolution.trim(),
      tech_stack: iStack
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setITitle('');
    setIProblem('');
    setISolution('');
    setShowNewIdea(false);
  };

  return (
    <div className="space-y-6">
      {/* Header + Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-glass)] p-1">
          <button
            onClick={() => setSubView('projects')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              subView === 'projects'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Active Projects ({approvedProjects.length})
          </button>
          <button
            onClick={() => setSubView('ideas')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              subView === 'ideas'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Idea Pitches ({ideas.length})
          </button>
        </div>

        <button
          onClick={() =>
            subView === 'projects' ? setShowNewProject(true) : setShowNewIdea(true)
          }
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)] hover:opacity-95 transition"
        >
          <Plus className="h-4 w-4" />
          {subView === 'projects' ? 'New Project' : 'Pitch Idea'}
        </button>
      </div>

      {subView === 'projects' ? (
        <>
          {/* Pending Project Proposals (Admin/Steward review or Builder's own pending) */}
          {canModerate && pendingProjects.length > 0 && onReviewProjectProposal && (
            <div className="vantage-card rounded-3xl p-5 space-y-3 border border-amber-500/30">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Pending Project Approvals ({pendingProjects.length})
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                {pendingProjects.map((pp) => {
                  const creator = profiles.find(
                    (m) => m.id === pp.created_by || m.id === pp.lead_id
                  );
                  const creatorName = creator?.full_name ?? 'Community Member';
                  return (
                    <div
                      key={pp.id}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 space-y-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{pp.title}</p>
                        {pp.tagline && (
                          <p className="text-xs text-[var(--text-secondary)] line-clamp-1">
                            {pp.tagline}
                          </p>
                        )}
                        <p className="text-[11px] text-[var(--text-muted)] mt-1">
                          Suggested by{' '}
                          {creator ? (
                            <button
                              type="button"
                              onClick={() => onInspectMember(creator)}
                              className="font-semibold text-[var(--accent-bright)] hover:underline"
                            >
                              {creatorName}
                            </button>
                          ) : (
                            <span className="font-semibold">{creatorName}</span>
                          )}{' '}
                          · becomes Team Lead on approval
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => void onReviewProjectProposal(pp.id, 'approved', true)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                        >
                          Approve (Open for all)
                        </button>
                        <button
                          type="button"
                          onClick={() => void onReviewProjectProposal(pp.id, 'approved', false)}
                          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                        >
                          Approve (Closed)
                        </button>
                        <button
                          type="button"
                          onClick={() => void onReviewProjectProposal(pp.id, 'rejected')}
                          className="rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-[11px] font-semibold text-rose-400 hover:bg-rose-500/10"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!canModerate && myPendingProjects.length > 0 && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              <strong>Pending Approval:</strong>{' '}
              {myPendingProjects.map((p) => p.title).join(', ')} — waiting for Admin or Steward
              approval. Once approved, you will automatically enter the project.
            </div>
          )}

          {/* Project Selector Cards */}
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {approvedProjects.map((p) => {
              const pct = calculateProjectProgress(tasks, p.id);
              const active = activeProject?.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={`rounded-2xl px-4 py-2.5 text-left border whitespace-nowrap transition ${
                    active
                      ? 'border-[var(--border-strong)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'vantage-card hover:border-[var(--border-strong)]'
                  }`}
                >
                  <p className="text-xs font-bold flex items-center gap-1.5">
                    {p.is_public === false ? (
                      <Lock className="h-3 w-3 text-amber-400 shrink-0" />
                    ) : (
                      <Globe className="h-3 w-3 text-emerald-400 shrink-0" />
                    )}
                    {p.title}
                  </p>
                  <p
                    className={`text-[11px] tabular-nums ${
                      active ? 'opacity-80' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {p.is_public === false ? 'Closed' : 'Open'} · {pct}% complete ·{' '}
                    {p.status.replace('_', ' ')}
                  </p>
                </button>
              );
            })}
          </div>

          {activeProject && !canViewDetails && (
            <div className="vantage-card rounded-3xl p-8 max-w-xl mx-auto text-center space-y-4">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Lock className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Closed Project · Approval Required
                </span>
                <h2 className="font-display text-xl font-extrabold pt-1">
                  {activeProject.title}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">{activeProject.tagline}</p>
              </div>

              {myJoinRequest?.status === 'pending' ? (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)]">
                  Your request to join this project is <strong>pending approval</strong> from the
                  Founder or Project Lead.
                </div>
              ) : myJoinRequest?.status === 'rejected' ? (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
                  Your previous join request was declined.
                </div>
              ) : (
                onRequestProjectJoin && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await onRequestProjectJoin(activeProject.id, joinNote);
                      setJoinNote('');
                    }}
                    className="space-y-3 text-left"
                  >
                    <input
                      value={joinNote}
                      onChange={(e) => setJoinNote(e.target.value)}
                      placeholder="Optional note on how you can contribute..."
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs outline-none"
                    />
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)]"
                    >
                      <UserPlus className="h-4 w-4" /> Request Access to Enter
                    </button>
                  </form>
                )
              )}
            </div>
          )}

          {activeProject && canViewDetails && (
            <div className="grid lg:grid-cols-12 gap-6">
              {/* Left 7 cols */}
              <div className="lg:col-span-7 space-y-6">
                <div className="vantage-card rounded-3xl p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-extrabold">
                        {activeProject.title}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        {activeProject.tagline}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeProject.live_url && (
                        <a
                          href={activeProject.live_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-bright)]"
                        >
                          Live Site <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {activeProject.repo_url && (
                        <a
                          href={activeProject.repo_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                        >
                          <GitBranch className="h-3 w-3" /> Repo
                        </a>
                      )}
                      {isAdmin && onUpdateProject && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProject(activeProject);
                            setETitle(activeProject.title);
                            setETagline(activeProject.tagline || '');
                            setEDesc(activeProject.description || '');
                            setEStatus(activeProject.status);
                            setEIsPublic(activeProject.is_public !== false);
                            setELive(activeProject.live_url || '');
                            setERepo(activeProject.repo_url || '');
                            setEStack(activeProject.tech_stack.join(', '));
                          }}
                          title="Edit project"
                          aria-label="Edit project"
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                      )}
                      {isAdmin && onDeleteProject && (
                        <button
                          type="button"
                          onClick={() => setDeletingProject(activeProject)}
                          title="Delete project"
                          aria-label="Delete project"
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-400 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-[var(--text-secondary)]">
                    {activeProject.description}
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {activeProject.tech_stack.map((tech) => (
                      <span
                        key={tech}
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between text-xs font-semibold tabular-nums">
                      <span>Weighted Checklist Progress</span>
                      <span>{progress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-bright)] transition-all"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Checklist */}
                <div className="vantage-card rounded-3xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold">
                      Milestone Checklist
                    </h3>
                    {canAssignTasks && (
                      <button
                        onClick={() => setShowNewTask(true)}
                        className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-bright)]"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Milestone
                      </button>
                    )}
                  </div>

                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {(['All', ...PHASES] as const).map((ph) => (
                      <button
                        key={ph}
                        onClick={() => setPhaseFilter(ph)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                          phaseFilter === ph
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                        }`}
                      >
                        {ph}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2">
                    {projectTasks.map((task) => {
                      const assignee = profiles.find((p) => p.id === task.assigned_to);
                      return (
                        <div
                          key={task.id}
                          className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5"
                        >
                          <button
                            type="button"
                            disabled={!canParticipate}
                            onClick={() => canParticipate && onToggleTask(task.id)}
                            className="flex items-start gap-3 text-left flex-1 disabled:cursor-default"
                          >
                            {task.is_done ? (
                              <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-500 shrink-0" />
                            ) : (
                              <Circle className="h-4 w-4 mt-0.5 text-[var(--text-muted)] shrink-0" />
                            )}
                            <div>
                              <p
                                className={`text-xs font-semibold ${
                                  task.is_done ? 'line-through text-[var(--text-muted)]' : ''
                                }`}
                              >
                                {task.title}
                              </p>
                              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                                {task.phase} · {task.role_type} · Wt {task.weight}
                                {task.is_launch_critical ? ' · Critical' : ''}
                                {assignee ? ` · ${assignee.full_name.split(' ')[0]}` : ''}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {(isAdmin || isProjectLead) && task.is_done && (
                              <button
                                type="button"
                                onClick={() => onVerifyTask(task.id)}
                                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold border border-[var(--border)] bg-[var(--bg-elevated)] transition"
                                style={{
                                  color: task.verified_by_admin
                                    ? 'var(--success)'
                                    : 'var(--text-muted)',
                                }}
                              >
                                <ShieldCheck className="h-3 w-3" />
                                {task.verified_by_admin ? 'Verified' : 'Verify'}
                              </button>
                            )}
                            {(isAdmin || isProjectLead) && onUpdateTask && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTask(task);
                                  setEtTitle(task.title);
                                  setEtPhase(task.phase);
                                  setEtWeight(task.weight);
                                  setEtRole(task.role_type);
                                  setEtAssignee(task.assigned_to ?? '');
                                  setEtCritical(task.is_launch_critical);
                                  setEtDone(task.is_done);
                                }}
                                title="Edit milestone"
                                aria-label={`Edit milestone ${task.title}`}
                                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {(isAdmin || isProjectLead) && onDeleteTask && (
                              <button
                                type="button"
                                onClick={() => setDeletingTask(task)}
                                title="Delete milestone"
                                aria-label={`Delete milestone ${task.title}`}
                                className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right 5 cols: Contribution Calculator + Smart Matcher */}
              <div className="lg:col-span-5 space-y-6">
                <div className="vantage-card rounded-3xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display text-base font-bold">
                        Weighted Contribution Calculator
                      </h3>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Weight × Role × Launch-Critical × Admin Verification
                      </p>
                    </div>
                    <Sliders className="h-4 w-4 text-[var(--accent-bright)]" />
                  </div>

                  {contributions.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      Complete checklist tasks to compute member contributions.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {/* Multi-contributor stacked distribution bar */}
                      <div className="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden flex">
                        {contributions.map((c, idx) => {
                          const palette = ['#1D4ED8', '#0D9488', '#6366F1', '#D97706', '#E11D48'];
                          return (
                            <div
                              key={c.userId}
                              title={`${c.profile?.full_name ?? 'Member'}: ${c.finalPct}%`}
                              style={{
                                width: `${Math.max(2, c.finalPct)}%`,
                                backgroundColor: palette[idx % palette.length],
                              }}
                            />
                          );
                        })}
                      </div>
                      {contributions.map((c) => (
                        <div
                          key={c.userId}
                          className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <button
                              onClick={() => c.profile && onInspectMember(c.profile)}
                              className="text-xs font-bold hover:underline"
                            >
                              {c.profile?.full_name ?? 'Member'}
                            </button>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[var(--accent-bright)] tabular-nums">
                                {c.finalPct}%
                              </span>
                              {c.isOverridden && (
                                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500">
                                  Admin Adjusted
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--accent-bright)]"
                              style={{ width: `${Math.min(100, c.finalPct)}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                            <span>
                              {c.completedTasks} tasks · {c.rawPoints} pts (auto{' '}
                              {c.calculatedPct}%)
                            </span>
                            {isAdmin && (
                              <button
                                onClick={() => {
                                  setEditingOverrideUser(
                                    editingOverrideUser === c.userId ? null : c.userId
                                  );
                                  setOverrideVal(c.finalPct);
                                  setOverrideNote(c.overrideNote ?? '');
                                }}
                                className="font-semibold text-[var(--accent-bright)] hover:underline"
                              >
                                Adjust
                              </button>
                            )}
                          </div>

                          {isAdmin && editingOverrideUser === c.userId && (
                            <div className="pt-2 border-t border-[var(--border)] flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={overrideVal}
                                onChange={(e) => setOverrideVal(Number(e.target.value))}
                                className="w-20 rounded-lg border border-[var(--border)] bg-[var(--bg-base)] px-2 py-1 text-xs"
                              />
                              <input
                                value={overrideNote}
                                onChange={(e) => setOverrideNote(e.target.value)}
                                placeholder="Reason"
                                className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-base)] px-2 py-1 text-xs"
                              />
                              <button
                                onClick={async () => {
                                  await onSetOverride(
                                    activeProject.id,
                                    c.userId,
                                    overrideVal,
                                    overrideNote
                                  );
                                  setEditingOverrideUser(null);
                                }}
                                className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-fg)]"
                              >
                                Save
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Project Team & Access Control */}
                <div className="vantage-card rounded-3xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold flex items-center gap-2">
                      <Users className="h-4 w-4 text-[var(--accent-bright)]" />
                      Project Team & Access
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        isOpenProject
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {isOpenProject ? (
                        <>
                          <Globe className="h-2.5 w-2.5" /> Open
                        </>
                      ) : (
                        <>
                          <Lock className="h-2.5 w-2.5" /> Closed
                        </>
                      )}
                    </span>
                  </div>

                  {/* Pending Join Requests (Admin / Project Lead) */}
                  {(isAdmin || isProjectLead) && activePendingRequests.length > 0 && onReviewProjectJoinRequest && (
                    <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                        Pending Entry Requests ({activePendingRequests.length})
                      </p>
                      {activePendingRequests.map((req) => {
                        const requester = profiles.find((p) => p.id === req.profile_id);
                        return (
                          <div
                            key={req.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-2.5"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">
                                {requester?.full_name ?? 'Member'}
                              </p>
                              {req.note && (
                                <p className="text-[11px] text-[var(--text-muted)] truncate">
                                  “{req.note}”
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void onReviewProjectJoinRequest(req.id, 'approved')}
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void onReviewProjectJoinRequest(req.id, 'rejected')}
                                className="rounded-lg border border-rose-500/30 px-2 py-1 text-[11px] font-semibold text-rose-400 hover:bg-rose-500/10"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add Member / Assign Project Lead (Admin or Project Lead) */}
                  {(isAdmin || isProjectLead) && onSetProjectMemberRole && nonMemberApproved.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={addMemberId}
                        onChange={(e) => setAddMemberId(e.target.value)}
                        className="flex-1 min-w-[140px] rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Select member to add...</option>
                        {nonMemberApproved.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.full_name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={addMemberRole}
                        onChange={(e) => setAddMemberRole(e.target.value as ProjectMemberRole)}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                      >
                        <option value="builder">Team Member</option>
                        {isAdmin && <option value="project_lead">Project Lead</option>}
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        type="button"
                        disabled={!addMemberId}
                        onClick={async () => {
                          if (!addMemberId) return;
                          await onSetProjectMemberRole(activeProject.id, addMemberId, addMemberRole);
                          setAddMemberId('');
                          setAddMemberRole('builder');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-40"
                      >
                        <UserPlus className="h-3.5 w-3.5" /> Add
                      </button>
                    </div>
                  )}

                  {/* Current Project Team List */}
                  {activeProjectMembers.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      {isOpenProject
                        ? 'Open project — all approved community members can view details and contribute.'
                        : 'No members added yet. Add a Project Lead or Team Member above.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeProjectMembers.map((pm) => {
                        const member = profiles.find((p) => p.id === pm.profile_id);
                        if (!member) return null;
                        const canRemoveThis =
                          onRemoveProjectMember &&
                          (isAdmin || (isProjectLead && pm.role !== 'project_lead'));
                        return (
                          <div
                            key={pm.id}
                            className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2"
                          >
                            <button
                              type="button"
                              onClick={() => onInspectMember(member)}
                              className="text-left min-w-0"
                            >
                              <p className="text-xs font-semibold truncate hover:underline">
                                {member.full_name}
                              </p>
                              <p className="text-[10px] text-[var(--text-muted)]">
                                {pm.role === 'project_lead'
                                  ? 'Project Lead (Tasks & Entry)'
                                  : pm.role === 'viewer'
                                    ? 'Viewer'
                                    : 'Team Member'}
                              </p>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {isAdmin && onSetProjectMemberRole && (
                                <select
                                  aria-label={`Project role for ${member.full_name}`}
                                  value={pm.role}
                                  onChange={(e) =>
                                    void onSetProjectMemberRole(
                                      activeProject.id,
                                      pm.profile_id,
                                      e.target.value as ProjectMemberRole
                                    )
                                  }
                                  className="rounded-lg border border-[var(--border)] bg-[var(--bg-base)] px-2 py-1 text-[11px]"
                                >
                                  <option value="project_lead">Project Lead</option>
                                  <option value="builder">Team Member</option>
                                  <option value="viewer">Viewer</option>
                                </select>
                              )}
                              {canRemoveThis && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onRemoveProjectMember(activeProject.id, pm.profile_id)
                                  }
                                  title="Remove from project"
                                  aria-label={`Remove ${member.full_name} from project`}
                                  className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/10"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="vantage-card rounded-3xl p-6 space-y-3">
                  <h3 className="font-display text-sm font-bold flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[var(--accent-bright)]" />
                    Suggested Builders for This Stack
                  </h3>
                  <div className="space-y-2">
                    {suggestedBuilders.map(({ member, matches }) => (
                      <button
                        key={member.id}
                        onClick={() => onInspectMember(member)}
                        className="flex w-full items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left hover:border-[var(--border-strong)] transition"
                      >
                        <div>
                          <p className="text-xs font-semibold">{member.full_name}</p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            Matches: {matches.join(', ')}
                          </p>
                        </div>
                        <span className="text-[11px] font-medium text-[var(--accent-bright)]">
                          {member.availability}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        /* Idea Pitches Sub-View */
        <div className="grid md:grid-cols-2 gap-5">
          {ideas.map((idea) => {
            const author = profiles.find((p) => p.id === idea.author_id);
            const voted = idea.upvotes.includes(currentUserId);
            return (
              <div key={idea.id} className="vantage-card rounded-3xl p-6 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold flex items-center gap-1.5">
                      <Lightbulb className="h-4 w-4 text-[var(--accent-bright)]" />
                      {idea.title}
                    </h3>
                    {author && (
                      <button
                        onClick={() => onInspectMember(author)}
                        className="text-[11px] text-[var(--text-muted)] hover:underline"
                      >
                        Pitched by {author.full_name}
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => onToggleUpvote(idea.id)}
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold border tabular-nums transition ${
                      voted
                        ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-bright)]'
                        : 'border-[var(--border)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <ArrowBigUp className="h-4 w-4" />
                    {idea.upvotes.length}
                  </button>
                </div>

                <p className="text-xs text-[var(--text-secondary)]">
                  <strong>Problem:</strong> {idea.problem}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  <strong>Solution:</strong> {idea.solution}
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {idea.tech_stack.map((t) => (
                    <span
                      key={t}
                      className="rounded-lg bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium"
                    >
                      {t}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                  {ENABLE_CHAT ? (
                    <button
                      onClick={() => onDiscussIdeaInChat(idea)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-bright)] hover:underline"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> Discuss in Chat
                    </button>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Community Idea
                    </span>
                  )}

                  <div className="flex items-center gap-2">
                    {idea.status === 'promoted' ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[10px] font-bold"
                        style={{ color: 'var(--success)' }}
                      >
                        <Sparkles className="h-3 w-3" /> Promoted
                      </span>
                    ) : canModerate ? (
                      <button
                        onClick={() => onPromoteIdea(idea)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent-bright)] hover:bg-[var(--accent-soft)]"
                      >
                        <Rocket className="h-3 w-3" /> Promote to Project
                      </button>
                    ) : null}
                    {isAdmin && onDeleteIdea && (
                      <button
                        type="button"
                        onClick={() => setDeletingIdea(idea)}
                        title="Remove pitched idea"
                        aria-label={`Remove idea ${idea.title}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-400 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3 w-3" /> Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: New Project */}
      {showNewProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setShowNewProject(false)}
        >
          <form
            onSubmit={handleCreateProject}
            onClick={(e) => e.stopPropagation()}
            className="vantage-card w-full max-w-lg rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">
                {canModerate ? 'Launch New Project' : 'Request New Project'}
              </h2>
              <button type="button" onClick={() => setShowNewProject(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            {!canModerate && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                Builders need Admin or Steward approval to start a project directly. Once approved,
                you will automatically enter it.
              </p>
            )}
            <input
              required
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              placeholder="Project title"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <input
              value={pTagline}
              onChange={(e) => setPTagline(e.target.value)}
              placeholder="Short tagline"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <select
              value={pIsPublic ? 'open' : 'closed'}
              onChange={(e) => setPIsPublic(e.target.value === 'open')}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs"
            >
              <option value="open">Open Project — all approved members can participate</option>
              <option value="closed">Closed Project — Admin or Project Lead approval required</option>
            </select>
            {isAdmin && onSetProjectMemberRole && (
              <select
                value={pLeadId}
                onChange={(e) => setPLeadId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs"
              >
                <option value="">Assign Project Lead (optional)</option>
                {approvedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} ({m.role_title})
                  </option>
                ))}
              </select>
            )}
            <div className="grid grid-cols-2 gap-3">
              <input
                value={pLive}
                onChange={(e) => setPLive(e.target.value)}
                placeholder="Live website URL"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
              />
              <input
                value={pRepo}
                onChange={(e) => setPRepo(e.target.value)}
                placeholder="GitHub repo URL"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
              />
            </div>
            <input
              value={pStack}
              onChange={(e) => setPStack(e.target.value)}
              placeholder="Tech stack (comma separated)"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <textarea
              rows={2}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              placeholder="Scope & business problem..."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewProject(false)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                Create Project
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Milestone */}
      {showNewTask && activeProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setShowNewTask(false)}
        >
          <form
            onSubmit={handleAddTask}
            onClick={(e) => e.stopPropagation()}
            className="vantage-card w-full max-w-md rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Add Milestone</h2>
              <button type="button" onClick={() => setShowNewTask(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              placeholder="Milestone task title"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={tPhase}
                onChange={(e) => setTPhase(e.target.value as TaskPhase)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs"
              >
                {PHASES.map((ph) => (
                  <option key={ph}>{ph}</option>
                ))}
              </select>
              <select
                value={tWeight}
                onChange={(e) =>
                  setTWeight(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)
                }
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs"
              >
                {[1, 2, 3, 4, 5].map((w) => (
                  <option key={w} value={w}>
                    Weight {w}
                  </option>
                ))}
              </select>
              <select
                value={tRole}
                onChange={(e) => setTRole(e.target.value as TaskRoleType)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs"
              >
                {ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <select
                value={tAssignee}
                onChange={(e) => setTAssignee(e.target.value)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs"
              >
                <option value="">Unassigned (credit whoever completes)</option>
                {approvedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={tCritical}
                onChange={(e) => setTCritical(e.target.checked)}
              />
              Launch-Critical (1.25× contribution weight)
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewTask(false)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                Add Task
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Pitch Idea */}
      {showNewIdea && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setShowNewIdea(false)}
        >
          <form
            onSubmit={handleCreateIdea}
            onClick={(e) => e.stopPropagation()}
            className="vantage-card w-full max-w-lg rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Pitch New Idea</h2>
              <button type="button" onClick={() => setShowNewIdea(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              value={iTitle}
              onChange={(e) => setITitle(e.target.value)}
              placeholder="Idea title"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <select
              value={iChannelId || channels[0]?.id || ''}
              onChange={(e) => setIChannelId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs"
            >
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </select>
            <input
              value={iProblem}
              onChange={(e) => setIProblem(e.target.value)}
              placeholder="Business problem it solves"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <textarea
              rows={2}
              value={iSolution}
              onChange={(e) => setISolution(e.target.value)}
              placeholder="Proposed solution & architecture"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <input
              value={iStack}
              onChange={(e) => setIStack(e.target.value)}
              placeholder="Tech stack (comma separated)"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewIdea(false)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                Publish Pitch
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Project Modal (Founder/Admin only) */}
      {isAdmin && editingProject && onUpdateProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!eTitle.trim()) return;
              const ok = await onUpdateProject(editingProject.id, {
                title: eTitle.trim(),
                tagline: eTagline.trim(),
                description: eDesc.trim(),
                status: eStatus,
                is_public: eIsPublic,
                live_url: eLive.trim(),
                repo_url: eRepo.trim(),
                tech_stack: eStack
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              });
              if (ok) setEditingProject(null);
            }}
            className="vantage-card w-full max-w-lg rounded-3xl p-6 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Edit Project</h2>
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                aria-label="Close edit project modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              placeholder="Project title"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <input
              value={eTagline}
              onChange={(e) => setETagline(e.target.value)}
              placeholder="One-line value proposition"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <select
              value={eStatus}
              onChange={(e) => setEStatus(e.target.value as ProjectStatus)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs"
            >
              <option value="idea">Idea</option>
              <option value="in_progress">In Progress</option>
              <option value="beta">Beta</option>
              <option value="shipped">Shipped</option>
            </select>
            <select
              value={eIsPublic ? 'open' : 'closed'}
              onChange={(e) => setEIsPublic(e.target.value === 'open')}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs"
            >
              <option value="open">Open Project (All approved members can participate)</option>
              <option value="closed">Closed Project (Requires Admin / Project Lead approval)</option>
            </select>
            <textarea
              rows={3}
              value={eDesc}
              onChange={(e) => setEDesc(e.target.value)}
              placeholder="What are we shipping and why?"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={eLive}
                onChange={(e) => setELive(e.target.value)}
                placeholder="Live URL (https://...)"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs outline-none"
              />
              <input
                value={eRepo}
                onChange={(e) => setERepo(e.target.value)}
                placeholder="Repo URL (https://github.com/...)"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs outline-none"
              />
            </div>
            <input
              value={eStack}
              onChange={(e) => setEStack(e.target.value)}
              placeholder="Tech stack (comma separated)"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Project Confirmation (Founder/Admin only) */}
      <ConfirmDialog
        open={Boolean(isAdmin && deletingProject)}
        title="Delete project"
        description={
          deletingProject
            ? `Permanently delete "${deletingProject.title}"?`
            : ''
        }
        confirmLabel="Delete project"
        variant="danger"
        subject={
          deletingProject
            ? {
                name: deletingProject.title,
                subtitle: deletingProject.tagline || deletingProject.status,
              }
            : undefined
        }
        consequences={[
          'All tasks, checklists, and contribution overrides for this project will be permanently deleted.',
          'Only the Founder / Admin can delete projects.',
        ]}
        onConfirm={async () => {
          if (!deletingProject || !onDeleteProject) return;
          const targetId = deletingProject.id;
          const ok = await onDeleteProject(targetId);
          if (ok) {
            setDeletingProject(null);
            const nextProj = projects.find((p) => p.id !== targetId);
            setSelectedId(nextProj?.id ?? '');
          }
        }}
        onClose={() => setDeletingProject(null)}
      />

      {/* Delete Pitched Idea Confirmation (Founder/Admin only) */}
      <ConfirmDialog
        open={Boolean(isAdmin && deletingIdea)}
        title="Remove pitched idea"
        description={
          deletingIdea
            ? `Permanently remove "${deletingIdea.title}" from Idea Pitches?`
            : ''
        }
        confirmLabel="Remove idea"
        variant="danger"
        subject={
          deletingIdea
            ? {
                name: deletingIdea.title,
                subtitle: deletingIdea.problem || 'Community pitch',
              }
            : undefined
        }
        consequences={[
          'This idea pitch and its upvote count will be permanently removed.',
          'Only the Founder / Admin can remove pitched ideas.',
        ]}
        onConfirm={async () => {
          if (!deletingIdea || !onDeleteIdea) return;
          const ok = await onDeleteIdea(deletingIdea.id);
          if (ok) setDeletingIdea(null);
        }}
        onClose={() => setDeletingIdea(null)}
      />

      {/* Edit Milestone Modal (Founder/Admin or Project Lead only) */}
      {(isAdmin || isProjectLead) && editingTask && onUpdateTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!etTitle.trim()) return;
              await onUpdateTask(editingTask.id, {
                title: etTitle.trim(),
                phase: etPhase,
                weight: etWeight,
                role_type: etRole,
                assigned_to: etAssignee || null,
                is_launch_critical: etCritical,
                is_done: etDone,
                completed_at: etDone
                  ? editingTask.completed_at ?? new Date().toISOString()
                  : null,
              });
              setEditingTask(null);
            }}
            className="vantage-card w-full max-w-md rounded-3xl p-6 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Edit Milestone</h2>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                aria-label="Close edit milestone modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              value={etTitle}
              onChange={(e) => setEtTitle(e.target.value)}
              placeholder="Milestone title"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={etPhase}
                onChange={(e) => setEtPhase(e.target.value as TaskPhase)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
              >
                {PHASES.map((ph) => (
                  <option key={ph} value={ph}>
                    {ph}
                  </option>
                ))}
              </select>
              <select
                value={etRole}
                onChange={(e) => setEtRole(e.target.value as TaskRoleType)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={etWeight}
                onChange={(e) => setEtWeight(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
              >
                {[1, 2, 3, 4, 5].map((w) => (
                  <option key={w} value={w}>
                    Weight {w}
                  </option>
                ))}
              </select>
              <select
                value={etAssignee}
                onChange={(e) => setEtAssignee(e.target.value)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
              >
                <option value="">Unassigned</option>
                {approvedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={etCritical}
                onChange={(e) => setEtCritical(e.target.checked)}
              />
              Launch-critical milestone (1.2x weight)
            </label>
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={etDone}
                onChange={(e) => setEtDone(e.target.checked)}
              />
              Mark as achieved / completed
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                Save Milestone
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Milestone Confirmation (Founder/Admin or Project Lead only) */}
      <ConfirmDialog
        open={Boolean((isAdmin || isProjectLead) && deletingTask)}
        title="Delete milestone"
        description={
          deletingTask
            ? `Permanently delete milestone "${deletingTask.title}"?`
            : ''
        }
        confirmLabel="Delete milestone"
        variant="danger"
        subject={
          deletingTask
            ? {
                name: deletingTask.title,
                subtitle: `${deletingTask.phase} · Weight ${deletingTask.weight}`,
              }
            : undefined
        }
        consequences={[
          'This milestone and its contribution points will be removed from the project.',
          'Only the Admin or Project Lead can delete milestones.',
        ]}
        onConfirm={async () => {
          if (!deletingTask || !onDeleteTask) return;
          await onDeleteTask(deletingTask.id);
          setDeletingTask(null);
        }}
        onClose={() => setDeletingTask(null)}
      />
    </div>
  );
};
