-- ============================================================================
-- VANTAGE11 RBAC — MIGRATION 006
-- Fair Community Roles: Founder (vantage6174@gmail.com), Steward, Builder
-- + Per-Project Scoped Roles (project_lead, builder, viewer)
-- ============================================================================

-- 1. Add global_role to profiles (default 'builder' for fair participation)
alter table public.profiles
  add column if not exists global_role text not null default 'builder'
  check (global_role in ('founder', 'steward', 'builder'));

-- Ensure sole owner vantage6174@gmail.com is always 'founder'
update public.profiles
set global_role = 'founder', is_admin = true, status = 'approved'
where lower(email) = 'vantage6174@gmail.com';

-- 2. Role helper functions
create or replace function public.is_vantage_founder()
returns boolean
language sql
stable
security definer
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'vantage6174@gmail.com';
$$;

create or replace function public.is_vantage_steward()
returns boolean
language sql
stable
security definer
as $$
  select
    public.is_vantage_founder()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.status = 'approved'
        and p.global_role in ('founder', 'steward')
    );
$$;

-- 3. Update handle_new_user() to set global_role cleanly
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_sole_founder boolean;
  safe_email text;
  safe_name text;
  safe_avatar text;
begin
  safe_email := lower(coalesce(new.email, ''));
  is_sole_founder := safe_email = 'vantage6174@gmail.com';
  safe_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(safe_email, '@', 1), ''),
    'Vantage Builder'
  );
  safe_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), ''),
    ''
  );

  insert into public.profiles (
    id, email, full_name, avatar_url, role_title, status, is_admin, global_role
  )
  values (
    new.id,
    safe_email,
    safe_name,
    safe_avatar,
    case when is_sole_founder then 'Founder & Admin' else 'Community Builder' end,
    case when is_sole_founder then 'approved' else 'pending' end,
    is_sole_founder,
    case when is_sole_founder then 'founder' else 'builder' end
  )
  on conflict (id) do update set
    email = excluded.email,
    avatar_url = case
      when coalesce(public.profiles.avatar_url, '') = '' then excluded.avatar_url
      else public.profiles.avatar_url
    end,
    is_admin = is_sole_founder,
    global_role = case when is_sole_founder then 'founder' else public.profiles.global_role end,
    status = case when is_sole_founder then 'approved' else public.profiles.status end,
    updated_at = now();

  return new;
end;
$$;

-- 4. Lock global_role in self-update RLS policy
drop policy if exists "Users can update own non-privileged profile fields" on public.profiles;
create policy "Users can update own non-privileged profile fields"
  on public.profiles for update
  using (auth.uid() = id and status = 'approved')
  with check (
    auth.uid() = id
    and status = 'approved'
    and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid())
    and global_role = (select p.global_role from public.profiles p where p.id = auth.uid())
    and impact_score = (select p.impact_score from public.profiles p where p.id = auth.uid())
    and email = (select p.email from public.profiles p where p.id = auth.uid())
  );

-- 5. Founder-only RPC to assign global_role (steward or builder)
create or replace function public.admin_set_member_role(
  target_user_id uuid,
  new_role text,
  p_reason text default ''
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  target_profile public.profiles;
  updated_profile public.profiles;
begin
  if not public.is_vantage_founder() then
    raise exception 'Forbidden: only the Vantage Founder can change global roles.';
  end if;

  if new_role not in ('steward', 'builder') then
    raise exception 'Invalid role: %. Allowed: steward, builder.', new_role;
  end if;

  select * into target_profile from public.profiles where id = target_user_id;
  if target_profile.id is null then
    raise exception 'Profile not found.';
  end if;
  if lower(target_profile.email) = 'vantage6174@gmail.com' then
    raise exception 'Founder role is immutable.';
  end if;

  update public.profiles
  set global_role = new_role, updated_at = now()
  where id = target_user_id
  returning * into updated_profile;

  insert into public.audit_logs (actor_id, action, target_entity, target_id, metadata)
  values (
    auth.uid(),
    'member_role_' || new_role,
    'profiles',
    target_user_id::text,
    jsonb_build_object('email', updated_profile.email, 'global_role', new_role, 'reason', coalesce(p_reason, ''))
  );

  return updated_profile;
end;
$$;

-- 6. Update admin_set_member_status: Stewards can approve/reject pending; only Founder can remove/restore
create or replace function public.admin_set_member_status(
  target_user_id uuid,
  new_status text,
  p_reason text default ''
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  target_profile public.profiles;
  updated_profile public.profiles;
begin
  if new_status not in ('pending', 'approved', 'rejected', 'removed') then
    raise exception 'Invalid status: %', new_status;
  end if;

  select * into target_profile from public.profiles where id = target_user_id;
  if target_profile.id is null then
    raise exception 'Profile not found.';
  end if;

  if lower(target_profile.email) = 'vantage6174@gmail.com' then
    raise exception 'Founder account cannot be modified.';
  end if;

  if new_status in ('removed', 'pending') or target_profile.status in ('approved', 'removed') then
    if not public.is_vantage_founder() then
      raise exception 'Forbidden: only the Founder can remove or restore members.';
    end if;
  else
    if not public.is_vantage_steward() then
      raise exception 'Forbidden: Steward or Founder privileges required.';
    end if;
  end if;

  update public.profiles
  set status = new_status, updated_at = now()
  where id = target_user_id
  returning * into updated_profile;

  insert into public.audit_logs (actor_id, action, target_entity, target_id, metadata)
  values (
    auth.uid(),
    'member_status_' || new_status,
    'profiles',
    target_user_id::text,
    jsonb_build_object('email', updated_profile.email, 'status', new_status, 'reason', coalesce(p_reason, ''))
  );

  if new_status in ('approved', 'rejected') then
    insert into public.notifications (recipient_id, actor_id, type, entity_type, entity_id, title, body)
    values (
      target_user_id,
      auth.uid(),
      case when new_status = 'approved' then 'approval' else 'rejection' end,
      'profiles',
      target_user_id,
      case when new_status = 'approved' then 'Welcome to Vantage11' else 'Membership Update' end,
      case when new_status = 'approved'
        then 'Your account has been approved. Welcome to the Vantage11 builder community.'
        else 'Your membership request was not approved.'
      end
    );
  end if;

  return updated_profile;
end;
$$;

-- 7. Allow Stewards + Founder to verify tasks
create or replace function public.admin_verify_task(
  target_task_id uuid,
  verified boolean
)
returns public.project_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_task public.project_tasks;
begin
  if not public.is_vantage_steward() then
    raise exception 'Forbidden: Steward or Founder privileges required.';
  end if;

  update public.project_tasks
  set
    verified_by_admin = verified,
    verified_by = case when verified then auth.uid() else null end,
    verified_at = case when verified then now() else null end,
    updated_at = now()
  where id = target_task_id
  returning * into updated_task;

  if updated_task.id is null then
    raise exception 'Task not found.';
  end if;

  insert into public.audit_logs (actor_id, action, target_entity, target_id, metadata)
  values (
    auth.uid(),
    case when verified then 'task_verified' else 'task_unverified' end,
    'project_tasks',
    target_task_id::text,
    jsonb_build_object('project_id', updated_task.project_id, 'title', updated_task.title)
  );

  return updated_task;
end;
$$;

-- 8. Per-project member role assignment RPC (Founder or project_lead)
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
  v_is_lead boolean;
begin
  if p_role not in ('project_lead', 'builder', 'viewer') then
    raise exception 'Invalid project role: %', p_role;
  end if;

  select exists(
    select 1 from public.project_members
    where project_id = p_project_id and profile_id = auth.uid() and role = 'project_lead'
  ) into v_is_lead;

  if not (public.is_vantage_founder() or v_is_lead) then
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
  alter publication supabase_realtime add table public.project_members;
exception when duplicate_object then
  null;
end $$;
