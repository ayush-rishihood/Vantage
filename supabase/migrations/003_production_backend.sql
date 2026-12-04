-- ============================================================================
-- VANTAGE11 PRODUCTION BACKEND — MIGRATION 003
-- Normalized schema, constraints, indexes, triggers, and strict RLS
-- ============================================================================

-- 1. Common updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Extend profiles for rejected state, versioning, and private-by-default fields
alter table public.profiles
  drop constraint if exists profiles_status_check;

alter table public.profiles
  add constraint profiles_status_check
  check (status in ('pending', 'approved', 'rejected', 'removed'));

alter table public.profiles
  add column if not exists version int not null default 1;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.set_updated_at();

-- Safe public directory view (exposes only community-safe fields to approved members)
create or replace view public.community_directory as
select
  id,
  full_name,
  avatar_url,
  role_title,
  bio,
  availability,
  github_url,
  linkedin_url,
  portfolio_url,
  expert_skills,
  learning_skills,
  skill_levels,
  past_projects,
  status,
  is_admin,
  impact_score,
  updated_at,
  created_at
from public.profiles
where status = 'approved';

-- 3. Extend projects with slug, phase, visibility, and updated_at trigger
alter table public.projects
  add column if not exists slug text unique,
  add column if not exists phase text not null default 'Core Build',
  add column if not exists is_public boolean not null default true;

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute procedure public.set_updated_at();

-- 4. Project Members (project-scoped roles without global admin privileges)
create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'builder' check (role in ('project_lead', 'builder', 'viewer')),
  joined_at timestamptz not null default now(),
  unique (project_id, profile_id)
);

create index if not exists idx_project_members_profile on public.project_members(profile_id);

-- 5. Extend project_tasks with description, priority, evidence, verification metadata, updated_at
alter table public.project_tasks
  add column if not exists description text not null default '',
  add column if not exists status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  add column if not exists priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  add column if not exists completion_evidence_url text default '',
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists trg_project_tasks_updated_at on public.project_tasks;
create trigger trg_project_tasks_updated_at
  before update on public.project_tasks
  for each row execute procedure public.set_updated_at();

create index if not exists idx_project_tasks_project_phase on public.project_tasks(project_id, phase);
create index if not exists idx_project_tasks_assignee on public.project_tasks(assigned_to);

-- 6. Idea Votes (unique one vote per approved member per idea)
alter table public.ideas
  add column if not exists upvote_count int not null default 0,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.idea_votes (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (idea_id, profile_id)
);

create index if not exists idx_idea_votes_idea on public.idea_votes(idea_id);

-- 7. Chat Channels & Private Channel Membership
create table if not exists public.chat_channels (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  is_private boolean not null default false,
  is_default boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.channel_members (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (channel_id, profile_id)
);

-- 8. Direct Conversations (deterministic ordered pair constraint)
create table if not exists public.direct_conversations (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint chk_dm_pair_order check (user_low < user_high),
  unique (user_low, user_high)
);

-- 9. Harden chat_messages with idempotency key, soft delete, conversation_id, and indexes
alter table public.chat_messages
  add column if not exists conversation_id uuid references public.direct_conversations(id) on delete cascade,
  add column if not exists client_mutation_id text,
  add column if not exists deleted_at timestamptz;

create unique index if not exists idx_chat_messages_idempotency
  on public.chat_messages(author_id, client_mutation_id)
  where client_mutation_id is not null;

create index if not exists idx_chat_messages_channel_created
  on public.chat_messages(channel_id, created_at desc);

create index if not exists idx_chat_messages_conv_created
  on public.chat_messages(conversation_id, created_at desc);

-- 10. Normalized Message Reactions (unique per message/member/emoji)
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (message_id, profile_id, emoji)
);

create index if not exists idx_message_reactions_msg on public.message_reactions(message_id);

-- 11. Message Attachments (private storage metadata)
create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  width int,
  height int,
  created_at timestamptz not null default now()
);

-- 12. Notifications (ready for future Web Push)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null check (type in ('dm', 'mention', 'reply', 'approval', 'rejection', 'task_assigned', 'task_verified', 'project_invite')),
  entity_type text not null,
  entity_id uuid,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient_unread
  on public.notifications(recipient_id, created_at desc)
  where read_at is null;

-- 13. Immutable Audit Logs (append-only, admin-only read)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_entity text not null,
  target_id text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);

-- 14. Enable RLS on all new tables
alter table public.project_members enable row level security;
alter table public.idea_votes enable row level security;
alter table public.chat_channels enable row level security;
alter table public.channel_members enable row level security;
alter table public.direct_conversations enable row level security;
alter table public.message_reactions enable row level security;
alter table public.message_attachments enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Helper: check if user is a member of a project
create or replace function public.is_project_member(p_project_id uuid)
returns boolean
language sql
stable
security definer
as $$
  select
    public.is_vantage_admin()
    or exists (
      select 1 from public.projects pr
      where pr.id = p_project_id and pr.is_public = true and public.is_approved_member()
    )
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = p_project_id and pm.profile_id = auth.uid()
    );
$$;

-- RLS Policies
drop policy if exists "Approved members view project memberships" on public.project_members;
create policy "Approved members view project memberships"
  on public.project_members for select
  using (public.is_approved_member());

drop policy if exists "Admin or project lead manages project members" on public.project_members;
create policy "Admin or project lead manages project members"
  on public.project_members for all
  using (
    public.is_vantage_admin()
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = project_members.project_id
        and pm.profile_id = auth.uid()
        and pm.role = 'project_lead'
    )
  );

drop policy if exists "Approved members read idea votes" on public.idea_votes;
create policy "Approved members read idea votes"
  on public.idea_votes for select
  using (public.is_approved_member());

drop policy if exists "Approved members manage own idea votes" on public.idea_votes;
create policy "Approved members manage own idea votes"
  on public.idea_votes for insert
  with check (public.is_approved_member() and auth.uid() = profile_id);

drop policy if exists "Approved members delete own idea votes" on public.idea_votes;
create policy "Approved members delete own idea votes"
  on public.idea_votes for delete
  using (public.is_approved_member() and auth.uid() = profile_id);

drop policy if exists "Approved members view public or joined chat channels" on public.chat_channels;
create policy "Approved members view public or joined chat channels"
  on public.chat_channels for select
  using (
    public.is_approved_member()
    and (
      is_private = false
      or public.is_vantage_admin()
      or exists (
        select 1 from public.channel_members cm
        where cm.channel_id = chat_channels.id and cm.profile_id = auth.uid()
      )
    )
  );

drop policy if exists "Approved members create chat channels" on public.chat_channels;
create policy "Approved members create chat channels"
  on public.chat_channels for insert
  with check (public.is_approved_member());

drop policy if exists "Channel members view own memberships" on public.channel_members;
create policy "Channel members view own memberships"
  on public.channel_members for select
  using (public.is_approved_member() and (profile_id = auth.uid() or public.is_vantage_admin()));

drop policy if exists "Participants view direct conversations" on public.direct_conversations;
create policy "Participants view direct conversations"
  on public.direct_conversations for select
  using (public.is_approved_member() and (user_low = auth.uid() or user_high = auth.uid()));

drop policy if exists "Approved members read reactions" on public.message_reactions;
create policy "Approved members read reactions"
  on public.message_reactions for select
  using (public.is_approved_member());

drop policy if exists "Approved members manage own reactions" on public.message_reactions;
create policy "Approved members manage own reactions"
  on public.message_reactions for insert
  with check (public.is_approved_member() and auth.uid() = profile_id);

drop policy if exists "Approved members remove own reactions" on public.message_reactions;
create policy "Approved members remove own reactions"
  on public.message_reactions for delete
  using (public.is_approved_member() and auth.uid() = profile_id);

drop policy if exists "Approved members view authorized attachments" on public.message_attachments;
create policy "Approved members view authorized attachments"
  on public.message_attachments for select
  using (public.is_approved_member());

drop policy if exists "Approved members upload own attachments" on public.message_attachments;
create policy "Approved members upload own attachments"
  on public.message_attachments for insert
  with check (public.is_approved_member() and auth.uid() = uploader_id);

drop policy if exists "Users read and mark own notifications" on public.notifications;
create policy "Users read and mark own notifications"
  on public.notifications for select
  using (auth.uid() = recipient_id);

drop policy if exists "Users update own notifications" on public.notifications;
create policy "Users update own notifications"
  on public.notifications for update
  using (auth.uid() = recipient_id);

drop policy if exists "Only sole admin reads audit logs" on public.audit_logs;
create policy "Only sole admin reads audit logs"
  on public.audit_logs for select
  using (public.is_vantage_admin());

-- Realtime publications for new tables (excluding audit_logs & private data)
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'idea_votes',
    'chat_channels',
    'message_reactions',
    'notifications'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
