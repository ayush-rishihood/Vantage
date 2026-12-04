-- ============================================================================
-- VANTAGE11 PROJECTS — MIGRATION 009
-- Open vs Closed projects (`is_public`), Join Requests (`project_join_requests`),
-- Project Lead task & entry permissions, and team member visibility.
-- ============================================================================

-- 1. Ensure `is_public` exists on projects (true = Open, false = Closed)
alter table public.projects
  add column if not exists is_public boolean not null default true;

-- 2. Project Join Requests (for Closed projects)
create table if not exists public.project_join_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, profile_id)
);

create index if not exists idx_project_join_requests_project
  on public.project_join_requests(project_id, status);

drop trigger if exists trg_project_join_requests_updated_at on public.project_join_requests;
create trigger trg_project_join_requests_updated_at
  before update on public.project_join_requests
  for each row execute procedure public.set_updated_at();

alter table public.project_join_requests enable row level security;

-- 3. Helper functions for project access & task/entry management
create or replace function public.is_project_lead(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_vantage_founder()
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = p_project_id
        and pm.profile_id = auth.uid()
        and pm.role = 'project_lead'
    );
$$;

create or replace function public.can_view_project_details(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_vantage_founder()
    or exists (
      select 1 from public.projects pr
      where pr.id = p_project_id
        and pr.is_public = true
        and public.is_approved_member()
    )
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = p_project_id
        and pm.profile_id = auth.uid()
    );
$$;

-- 4. RLS for project_tasks:
--    - Only team members (or all approved members on Open projects) can view tasks.
--    - On Open projects, approved members can add tasks; on Closed projects, only Founder or Project Lead can add tasks.
drop policy if exists "Approved members can view tasks" on public.project_tasks;
create policy "Approved members can view tasks"
  on public.project_tasks for select
  using (public.can_view_project_details(project_id));

drop policy if exists "Approved members can insert tasks" on public.project_tasks;
create policy "Approved members can insert tasks"
  on public.project_tasks for insert
  with check (
    public.is_vantage_founder()
    or public.is_project_lead(project_id)
    or (
      public.is_approved_member()
      and exists (
        select 1 from public.projects pr
        where pr.id = project_id and pr.is_public = true
      )
    )
  );

drop policy if exists "Approved members can update tasks" on public.project_tasks;
create policy "Approved members can update tasks"
  on public.project_tasks for update
  using (public.can_view_project_details(project_id));

-- 5. RLS for project_join_requests
drop policy if exists "View own or lead project join requests" on public.project_join_requests;
create policy "View own or lead project join requests"
  on public.project_join_requests for select
  using (
    auth.uid() = profile_id
    or public.is_project_lead(project_id)
  );

drop policy if exists "Approved members can request to join projects" on public.project_join_requests;
create policy "Approved members can request to join projects"
  on public.project_join_requests for insert
  with check (
    public.is_approved_member()
    and auth.uid() = profile_id
  );

drop policy if exists "Founder or project lead can update join requests" on public.project_join_requests;
create policy "Founder or project lead can update join requests"
  on public.project_join_requests for update
  using (public.is_project_lead(project_id));

-- 6. RPC: Review a join request (Founder or Project Lead)
create or replace function public.review_project_join_request(
  p_request_id uuid,
  p_decision text
)
returns public.project_join_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.project_join_requests;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision: %', p_decision;
  end if;

  select * into v_req
  from public.project_join_requests
  where id = p_request_id;

  if not found then
    raise exception 'Join request not found.';
  end if;

  if not public.is_project_lead(v_req.project_id) then
    raise exception 'Forbidden: Founder or project_lead privileges required.';
  end if;

  update public.project_join_requests
  set status = p_decision,
      reviewed_by = auth.uid(),
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  if p_decision = 'approved' then
    insert into public.project_members (project_id, profile_id, role)
    values (v_req.project_id, v_req.profile_id, 'builder')
    on conflict (project_id, profile_id) do nothing;
  end if;

  return v_req;
end;
$$;

-- 7. RPC: Remove a project member (Founder can remove anyone; Project Lead can remove non-leads)
create or replace function public.remove_project_member(
  p_project_id uuid,
  p_profile_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_role text;
begin
  if not public.is_project_lead(p_project_id) then
    raise exception 'Forbidden: Founder or project_lead privileges required.';
  end if;

  select role into v_target_role
  from public.project_members
  where project_id = p_project_id and profile_id = p_profile_id;

  if v_target_role = 'project_lead' and not public.is_vantage_founder() then
    raise exception 'Only the Founder can remove a project_lead.';
  end if;

  delete from public.project_members
  where project_id = p_project_id and profile_id = p_profile_id;

  return true;
end;
$$;

-- 8. Restrict set_project_member_role so only Founder can assign 'project_lead'
create or replace function public.set_project_member_role(
  p_project_id uuid,
  p_profile_id uuid,
  p_role text
)
returns public.project_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.project_members;
begin
  if p_role not in ('project_lead', 'builder', 'viewer') then
    raise exception 'Invalid project role: %', p_role;
  end if;

  if p_role = 'project_lead' and not public.is_vantage_founder() then
    raise exception 'Only the Founder / Admin can assign project_lead.';
  end if;

  if not public.is_project_lead(p_project_id) then
    raise exception 'Forbidden: Founder or project_lead privileges required.';
  end if;

  insert into public.project_members (project_id, profile_id, role)
  values (p_project_id, p_profile_id, p_role)
  on conflict (project_id, profile_id) do update set
    role = excluded.role
  returning * into v_row;

  return v_row;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.project_join_requests;
exception when duplicate_object then
  null;
end $$;
