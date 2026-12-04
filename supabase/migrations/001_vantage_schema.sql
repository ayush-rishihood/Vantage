-- ============================================================================
-- VANTAGE COMMUNITY PLATFORM — SUPABASE POSTGRESQL SCHEMA + RLS + REALTIME
-- Single-Admin Email: vantage6174@gmail.com
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper functions for RLS
create or replace function public.is_vantage_admin()
returns boolean
language sql
stable
security definer
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'vantage6174@gmail.com';
$$;

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  avatar_url text,
  role_title text not null default 'Builder',
  bio text not null default '',
  availability text not null default 'Building' check (availability in ('Building', 'Open to Collab', 'Deep Focus', 'Mentoring')),
  github_url text default '',
  linkedin_url text default '',
  portfolio_url text default '',
  expert_skills text[] not null default '{}',
  learning_skills text[] not null default '{}',
  skill_levels jsonb not null default '{}'::jsonb,
  past_projects jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'removed')),
  is_admin boolean not null default false,
  impact_score numeric not null default 0,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create or replace function public.is_approved_member()
returns boolean
language sql
stable
security definer
as $$
  select
    public.is_vantage_admin()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.status = 'approved'
    );
$$;

-- 2. PROJECTS
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  tagline text not null default '',
  description text not null default '',
  status text not null default 'in_progress' check (status in ('idea', 'in_progress', 'beta', 'shipped')),
  live_url text default '',
  repo_url text default '',
  demo_url text default '',
  tech_stack text[] not null default '{}',
  lead_id uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. PROJECT TASKS (Phased Checklist + Weighted Impact Inputs)
create table if not exists public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  phase text not null default 'Core Build' check (phase in ('Architecture', 'Core Build', 'Design & UX', 'QA & Launch')),
  title text not null,
  weight int not null default 2 check (weight between 1 and 5),
  role_type text not null default 'Core Contributor' check (role_type in ('Owner / Lead', 'Core Contributor', 'Reviewer / QA', 'Design / Docs')),
  assigned_to uuid references public.profiles(id) on delete set null,
  is_done boolean not null default false,
  is_launch_critical boolean not null default false,
  verified_by_admin boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 4. ADMIN CONTRIBUTION OVERRIDES
create table if not exists public.project_contribution_overrides (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  override_pct numeric not null check (override_pct >= 0 and override_pct <= 100),
  note text default '',
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (project_id, user_id)
);

-- 5. IDEA CHANNELS
create table if not exists public.idea_channels (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 6. IDEAS (Structured Pitches inside Channels)
create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.idea_channels(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  title text not null,
  problem text not null default '',
  solution text not null default '',
  tech_stack text[] not null default '{}',
  upvotes uuid[] not null default '{}',
  status text not null default 'brainstorming' check (status in ('brainstorming', 'promoted', 'archived')),
  promoted_project_id uuid references public.projects(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 7. CHAT MESSAGES (Realtime + Offline Outbox Sync)
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.idea_channels(id) on delete cascade,
  idea_id uuid references public.ideas(id) on delete set null,
  author_id uuid references public.profiles(id) on delete set null,
  content text not null,
  created_at timestamptz not null default now()
);

-- 8. AUTO-CREATE PROFILE ON GOOGLE OAUTH SIGNUP
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_sole_admin boolean;
begin
  is_sole_admin := lower(coalesce(new.email, '')) = 'vantage6174@gmail.com';
  insert into public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    role_title,
    status,
    is_admin
  )
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', ''),
    case when is_sole_admin then 'Founder & Admin' else 'Community Builder' end,
    case when is_sole_admin then 'approved' else 'pending' end,
    is_sole_admin
  )
  on conflict (id) do update set
    email = excluded.email,
    is_admin = is_sole_admin,
    status = case when is_sole_admin then 'approved' else public.profiles.status end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 9. ENABLE ROW-LEVEL SECURITY
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_tasks enable row level security;
alter table public.project_contribution_overrides enable row level security;
alter table public.idea_channels enable row level security;
alter table public.ideas enable row level security;
alter table public.chat_messages enable row level security;

-- PROFILES POLICIES
drop policy if exists "Users can view own profile or approved members can view all" on public.profiles;
create policy "Users can view own profile or approved members can view all"
  on public.profiles for select
  using (auth.uid() = id or public.is_approved_member());

drop policy if exists "Users can update own non-privileged profile fields" on public.profiles;
create policy "Users can update own non-privileged profile fields"
  on public.profiles for update
  using (auth.uid() = id and status = 'approved')
  with check (auth.uid() = id and status = 'approved' and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid()));

drop policy if exists "Sole admin can manage all profiles" on public.profiles;
create policy "Sole admin can manage all profiles"
  on public.profiles for all
  using (public.is_vantage_admin())
  with check (public.is_vantage_admin());

-- PROJECTS POLICIES
drop policy if exists "Approved members can view projects" on public.projects;
create policy "Approved members can view projects"
  on public.projects for select
  using (public.is_approved_member());

drop policy if exists "Approved members can create and update projects" on public.projects;
create policy "Approved members can create and update projects"
  on public.projects for insert
  with check (public.is_approved_member());

drop policy if exists "Approved members can update projects" on public.projects;
create policy "Approved members can update projects"
  on public.projects for update
  using (public.is_approved_member());

drop policy if exists "Sole admin can delete projects" on public.projects;
create policy "Sole admin can delete projects"
  on public.projects for delete
  using (public.is_vantage_admin());

-- PROJECT TASKS POLICIES
drop policy if exists "Approved members can view tasks" on public.project_tasks;
create policy "Approved members can view tasks"
  on public.project_tasks for select
  using (public.is_approved_member());

drop policy if exists "Approved members can insert tasks" on public.project_tasks;
create policy "Approved members can insert tasks"
  on public.project_tasks for insert
  with check (public.is_approved_member());

drop policy if exists "Approved members can update tasks" on public.project_tasks;
create policy "Approved members can update tasks"
  on public.project_tasks for update
  using (public.is_approved_member());

drop policy if exists "Sole admin or lead can delete tasks" on public.project_tasks;
create policy "Sole admin or lead can delete tasks"
  on public.project_tasks for delete
  using (public.is_vantage_admin());

-- CONTRIBUTION OVERRIDES POLICIES (Admin only write, approved members read)
drop policy if exists "Approved members can view contribution overrides" on public.project_contribution_overrides;
create policy "Approved members can view contribution overrides"
  on public.project_contribution_overrides for select
  using (public.is_approved_member());

drop policy if exists "Sole admin can manage contribution overrides" on public.project_contribution_overrides;
create policy "Sole admin can manage contribution overrides"
  on public.project_contribution_overrides for all
  using (public.is_vantage_admin())
  with check (public.is_vantage_admin());

-- IDEA CHANNELS POLICIES
drop policy if exists "Approved members can view idea channels" on public.idea_channels;
create policy "Approved members can view idea channels"
  on public.idea_channels for select
  using (public.is_approved_member());

drop policy if exists "Approved members can create idea channels" on public.idea_channels;
create policy "Approved members can create idea channels"
  on public.idea_channels for insert
  with check (public.is_approved_member());

-- IDEAS POLICIES
drop policy if exists "Approved members can view ideas" on public.ideas;
create policy "Approved members can view ideas"
  on public.ideas for select
  using (public.is_approved_member());

drop policy if exists "Approved members can post and upvote ideas" on public.ideas;
create policy "Approved members can post and upvote ideas"
  on public.ideas for insert
  with check (public.is_approved_member());

drop policy if exists "Approved members can update ideas" on public.ideas;
create policy "Approved members can update ideas"
  on public.ideas for update
  using (public.is_approved_member());

-- CHAT MESSAGES POLICIES
drop policy if exists "Approved members can view chat messages" on public.chat_messages;
create policy "Approved members can view chat messages"
  on public.chat_messages for select
  using (public.is_approved_member());

drop policy if exists "Approved members can send chat messages" on public.chat_messages;
create policy "Approved members can send chat messages"
  on public.chat_messages for insert
  with check (public.is_approved_member() and auth.uid() = author_id);

-- 10. SEED DEFAULT IDEA CHANNELS
insert into public.idea_channels (slug, name, description)
values
  ('saas-products', 'SaaS Products', 'B2B software ideas, internal tools, and customer platforms'),
  ('ai-workflows', 'AI & Automation', 'Agentic workflows, LLM tooling, and smart data pipelines'),
  ('design-systems', 'Design & UI', 'Sumi-nagashi aesthetics, micro-interactions, and DX'),
  ('learning-squads', 'Learning Squads', 'Pair up on new stacks, Rust, TypeScript, Go, or Cloud')
on conflict (slug) do nothing;

-- 11. ENABLE REALTIME FOR LIVE 100-MEMBER SYNC
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'projects',
    'project_tasks',
    'project_contribution_overrides',
    'ideas',
    'chat_messages'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
