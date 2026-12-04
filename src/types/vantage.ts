export type ThemeMode = 'sumi' | 'portal';

export type MemberStatus = 'pending' | 'approved' | 'rejected' | 'removed';

export type GlobalRole = 'founder' | 'steward' | 'builder';

export type ProjectMemberRole = 'project_lead' | 'builder' | 'viewer';

export interface ProjectMember {
  id: string;
  project_id: string;
  profile_id: string;
  role: ProjectMemberRole;
  joined_at: string;
}

export type ConnectionState =
  | 'live'
  | 'reconnecting'
  | 'offline'
  | 'syncing'
  | 'sync_failed';

export type OutboxState =
  | 'pending'
  | 'syncing'
  | 'synced'
  | 'failed'
  | 'conflict';

export type AvailabilityStatus =
  | 'Building'
  | 'Open to Collab'
  | 'Deep Focus'
  | 'Mentoring';

export type SkillLevel = 'Learning' | 'Proficient' | 'Expert' | 'Architect';

export interface PastProjectEntry {
  id: string;
  name: string;
  role: string;
  outcome: string;
  url?: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string;
  role_title: string;
  bio: string;
  availability: AvailabilityStatus;
  github_url?: string;
  linkedin_url?: string;
  portfolio_url?: string;
  contact_link?: string;
  phone?: string;
  expert_skills: string[];
  learning_skills: string[];
  skill_levels: Record<string, SkillLevel>;
  past_projects: PastProjectEntry[];
  status: MemberStatus;
  is_admin: boolean;
  global_role?: GlobalRole;
  impact_score: number;
  updated_at: string;
  created_at: string;
}

export type ProjectStatus = 'idea' | 'in_progress' | 'beta' | 'shipped';

export type TaskPhase =
  | 'Architecture'
  | 'Core Build'
  | 'Design & UX'
  | 'QA & Launch';

export type TaskRoleType =
  | 'Owner / Lead'
  | 'Core Contributor'
  | 'Reviewer / QA'
  | 'Design / Docs';

export interface Project {
  id: string;
  title: string;
  tagline: string;
  description: string;
  status: ProjectStatus;
  approval_status?: 'pending' | 'approved' | 'rejected';
  is_public?: boolean;
  live_url?: string;
  repo_url?: string;
  demo_url?: string;
  tech_stack: string[];
  lead_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectJoinRequest {
  id: string;
  project_id: string;
  profile_id: string;
  status: 'pending' | 'approved' | 'rejected';
  note?: string;
  reviewed_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectTask {
  id: string;
  project_id: string;
  phase: TaskPhase;
  title: string;
  weight: 1 | 2 | 3 | 4 | 5;
  role_type: TaskRoleType;
  assigned_to: string | null;
  is_done: boolean;
  is_launch_critical: boolean;
  verified_by_admin: boolean;
  completed_at?: string | null;
  created_at: string;
}

export type ProjectTaskUpdate = Partial<
  Pick<
    ProjectTask,
    'title' | 'phase' | 'weight' | 'role_type' | 'assigned_to' | 'is_launch_critical' | 'is_done' | 'completed_at'
  >
>;

export interface ContributionOverride {
  id: string;
  project_id: string;
  user_id: string;
  override_pct: number;
  note?: string;
  updated_by?: string | null;
  updated_at: string;
}

export interface IdeaChannel {
  id: string;
  slug: string;
  name: string;
  description: string;
  created_by?: string | null;
  is_default?: boolean;
  created_at: string;
}

export interface Idea {
  id: string;
  channel_id: string;
  author_id: string | null;
  title: string;
  problem: string;
  solution: string;
  tech_stack: string[];
  upvotes: string[];
  status: 'brainstorming' | 'promoted' | 'archived';
  promoted_project_id?: string | null;
  created_at: string;
}

export interface MessageAttachment {
  id: string;
  message_id: string;
  uploader_id: string;
  storage_path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  width?: number | null;
  height?: number | null;
  signed_url?: string;
  pending_upload?: boolean;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  recipient_id: string;
  actor_id?: string | null;
  type:
    | 'dm'
    | 'mention'
    | 'reply'
    | 'approval'
    | 'rejection'
    | 'task_assigned'
    | 'task_verified'
    | 'project_invite';
  entity_type: string;
  entity_id?: string | null;
  title: string;
  body: string;
  read_at?: string | null;
  created_at: string;
}

export interface ConflictRecord {
  id: string;
  mutationId: string;
  entityType: 'profile' | 'project_task' | 'idea';
  entityId: string;
  fieldSummary: string;
  localPayload: Record<string, unknown>;
  serverPayload: Record<string, unknown>;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  channel_id: string | null;
  conversation_id?: string | null;
  idea_id?: string | null;
  author_id: string | null;
  recipient_id?: string | null;
  reply_to_id?: string | null;
  reactions?: Record<string, string[]>;
  attachments?: MessageAttachment[];
  content: string;
  client_mutation_id?: string | null;
  edited_at?: string | null;
  deleted_at?: string | null;
  created_at: string;
  pending_sync?: boolean;
}

export type ChatRoomTarget =
  | { kind: 'channel'; channelId: string; ideaId?: string | null }
  | { kind: 'dm'; peerId: string };

export interface SendChatMessageInput {
  channelId?: string | null;
  recipientId?: string | null;
  content: string;
  ideaId?: string | null;
  replyToId?: string | null;
}

export interface SendChatMessageFn {
  (input: SendChatMessageInput): Promise<void>;
  (channelId: string, content: string, ideaId?: string | null): Promise<void>;
}

export interface OutboxPayloadMap {
  upsert_profile: { id: string; updates: Partial<Profile> };
  toggle_task: {
    id: string;
    is_done: boolean;
    completed_at: string | null;
    assigned_to?: string | null;
  };
  create_task: { task: ProjectTask };
  verify_task: { id: string; verified_by_admin: boolean };
  update_project_task: { id: string; updates: ProjectTaskUpdate };
  delete_project_task: { id: string };
  create_project: { project: Project };
  review_project_proposal: {
    project_id: string;
    decision: 'approved' | 'rejected';
    is_public?: boolean;
  };
  update_project: {
    id: string;
    updates: Partial<
      Pick<
        Project,
        | 'title'
        | 'tagline'
        | 'description'
        | 'status'
        | 'is_public'
        | 'live_url'
        | 'repo_url'
        | 'demo_url'
        | 'tech_stack'
      >
    > & { updated_at: string };
  };
  delete_project: { id: string };
  update_project_status: { id: string; status: ProjectStatus; updated_at: string };
  create_idea: { idea: Idea };
  delete_idea: { id: string };
  toggle_upvote: { id: string; upvotes: string[] };
  promote_idea: { id: string; promoted_project_id: string };
  create_channel: { channel: IdeaChannel };
  update_channel: { id: string; name: string; description: string };
  delete_channel: { id: string };
  send_message: { message: ChatMessage };
  toggle_reaction: {
    id: string;
    emoji: string;
    user_id: string;
    reactions: Record<string, string[]>;
  };
  admin_member_status: { id: string; status: MemberStatus; reason?: string };
  admin_member_role: { id: string; global_role: GlobalRole; reason?: string };
  set_project_member_role: {
    project_id: string;
    profile_id: string;
    role: ProjectMemberRole;
  };
  remove_project_member: {
    project_id: string;
    profile_id: string;
  };
  request_project_join: {
    request: ProjectJoinRequest;
  };
  review_project_join: {
    request_id: string;
    decision: 'approved' | 'rejected';
  };
  admin_override_contribution: { override: ContributionOverride };
}

export type OutboxMutationType = keyof OutboxPayloadMap;

export type OutboxMutation = {
  [K in OutboxMutationType]: {
    id: string;
    type: K;
    payload: OutboxPayloadMap[K];
    created_at: string;
    state?: OutboxState;
    base_updated_at?: string;
    retry_count?: number;
    next_retry_at?: number;
    last_error?: string;
  };
}[OutboxMutationType];

export type NavTab =
  | 'profile'
  | 'chat'
  | 'projects'
  | 'community'
  | 'admin'
  // Legacy tabs retained temporarily for M1-M3 compatibility; retired in M4
  | 'pulse'
  | 'skills'
  | 'ideas';
