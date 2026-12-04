-- ============================================================================
-- VANTAGE11 PRODUCTION BACKEND — MIGRATION 004
-- Private Storage Bucket + Storage RLS + Atomic Server RPCs + Rate Limiting
-- ============================================================================

-- 1. Private Storage Bucket for Chat & Project Attachments
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vantage-attachments',
  'vantage-attachments',
  false,
  10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/markdown',
    'application/json'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760;

-- Storage RLS: Only approved members can upload to their own folder and read authorized files
drop policy if exists "Approved members upload own attachments" on storage.objects;
create policy "Approved members upload own attachments"
  on storage.objects for insert
  with check (
    bucket_id = 'vantage-attachments'
    and public.is_approved_member()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Approved members read attachments via signed urls" on storage.objects;
create policy "Approved members read attachments via signed urls"
  on storage.objects for select
  using (
    bucket_id = 'vantage-attachments'
    and public.is_approved_member()
  );

drop policy if exists "Uploaders or admin delete own attachments" on storage.objects;
create policy "Uploaders or admin delete own attachments"
  on storage.objects for delete
  using (
    bucket_id = 'vantage-attachments'
    and (
      public.is_vantage_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

-- 2. Rate-limiting helper for chat sends (max 20 messages per minute per user)
create or replace function public.check_chat_rate_limit()
returns trigger
language plpgsql
security definer
as $$
declare
  recent_count int;
begin
  select count(*) into recent_count
  from public.chat_messages
  where author_id = new.author_id
    and created_at > now() - interval '1 minute';

  if recent_count >= 20 then
    raise exception 'Rate limit exceeded: please wait before sending more messages.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_chat_rate_limit on public.chat_messages;
create trigger trg_chat_rate_limit
  before insert on public.chat_messages
  for each row execute procedure public.check_chat_rate_limit();

-- 3. Atomic RPC: Sole Admin Member Approval / Rejection / Removal / Restore
create or replace function public.admin_set_member_status(
  target_user_id uuid,
  new_status text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_profile public.profiles;
begin
  if not public.is_vantage_admin() then
    raise exception 'Forbidden: sole admin privileges required.';
  end if;

  if new_status not in ('pending', 'approved', 'rejected', 'removed') then
    raise exception 'Invalid status: %', new_status;
  end if;

  update public.profiles
  set status = new_status, updated_at = now()
  where id = target_user_id
  returning * into updated_profile;

  if updated_profile.id is null then
    raise exception 'Profile not found.';
  end if;

  insert into public.audit_logs (actor_id, action, target_entity, target_id, metadata)
  values (
    auth.uid(),
    'member_status_' || new_status,
    'profiles',
    target_user_id::text,
    jsonb_build_object('email', updated_profile.email, 'status', new_status)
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
        then 'Your account has been approved by the Vantage11 Admin.'
        else 'Your membership request was not approved.'
      end
    );
  end if;

  return updated_profile;
end;
$$;

-- 4. Atomic RPC: Sole Admin Task Verification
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
  if not public.is_vantage_admin() then
    raise exception 'Forbidden: sole admin privileges required.';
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

  if verified and updated_task.assigned_to is not null and updated_task.assigned_to <> auth.uid() then
    insert into public.notifications (recipient_id, actor_id, type, entity_type, entity_id, title, body)
    values (
      updated_task.assigned_to,
      auth.uid(),
      'task_verified',
      'project_tasks',
      updated_task.id,
      'Milestone Verified',
      'Your task "' || updated_task.title || '" was verified by Admin.'
    );
  end if;

  return updated_task;
end;
$$;

-- 5. Atomic RPC: Sole Admin Contribution Override
create or replace function public.admin_set_contribution_override(
  p_project_id uuid,
  p_user_id uuid,
  p_override_pct numeric,
  p_note text default ''
)
returns public.project_contribution_overrides
language plpgsql
security definer
set search_path = public
as $$
declare
  result_row public.project_contribution_overrides;
begin
  if not public.is_vantage_admin() then
    raise exception 'Forbidden: sole admin privileges required.';
  end if;

  insert into public.project_contribution_overrides (project_id, user_id, override_pct, note, updated_by, updated_at)
  values (p_project_id, p_user_id, p_override_pct, coalesce(p_note, ''), auth.uid(), now())
  on conflict (project_id, user_id) do update set
    override_pct = excluded.override_pct,
    note = excluded.note,
    updated_by = auth.uid(),
    updated_at = now()
  returning * into result_row;

  insert into public.audit_logs (actor_id, action, target_entity, target_id, metadata)
  values (
    auth.uid(),
    'contribution_override',
    'project_contribution_overrides',
    result_row.id::text,
    jsonb_build_object('project_id', p_project_id, 'user_id', p_user_id, 'override_pct', p_override_pct)
  );

  return result_row;
end;
$$;

-- 6. Atomic RPC: Toggle Idea Vote
create or replace function public.toggle_idea_vote(p_idea_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_exists boolean;
  v_count int;
begin
  if not public.is_approved_member() then
    raise exception 'Forbidden: approved membership required.';
  end if;

  select exists(
    select 1 from public.idea_votes where idea_id = p_idea_id and profile_id = v_uid
  ) into v_exists;

  if v_exists then
    delete from public.idea_votes where idea_id = p_idea_id and profile_id = v_uid;
  else
    insert into public.idea_votes (idea_id, profile_id) values (p_idea_id, v_uid);
  end if;

  select count(*) into v_count from public.idea_votes where idea_id = p_idea_id;
  update public.ideas set upvote_count = v_count where id = p_idea_id;

  return v_count;
end;
$$;

-- 7. Atomic RPC: Deterministic Direct Conversation Creation
create or replace function public.get_or_create_direct_conversation(p_peer_id uuid)
returns public.direct_conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_conv public.direct_conversations;
begin
  if not public.is_approved_member() then
    raise exception 'Forbidden: approved membership required.';
  end if;
  if v_uid = p_peer_id then
    raise exception 'Cannot create a direct conversation with yourself.';
  end if;

  if v_uid < p_peer_id then
    v_low := v_uid;
    v_high := p_peer_id;
  else
    v_low := p_peer_id;
    v_high := v_uid;
  end if;

  insert into public.direct_conversations (user_low, user_high)
  values (v_low, v_high)
  on conflict (user_low, user_high) do nothing;

  select * into v_conv
  from public.direct_conversations
  where user_low = v_low and user_high = v_high;

  return v_conv;
end;
$$;

-- 8. Atomic RPC: Promote Idea to Project
create or replace function public.promote_idea_to_project(p_idea_id uuid)
returns public.projects
language plpgsql
security definer
set search_path = public
as $$
declare
  v_idea public.ideas;
  v_project public.projects;
begin
  if not public.is_approved_member() then
    raise exception 'Forbidden: approved membership required.';
  end if;

  select * into v_idea from public.ideas where id = p_idea_id;
  if v_idea.id is null then
    raise exception 'Idea not found.';
  end if;

  if v_idea.promoted_project_id is not null then
    select * into v_project from public.projects where id = v_idea.promoted_project_id;
    return v_project;
  end if;

  insert into public.projects (title, tagline, description, status, tech_stack, lead_id, created_by)
  values (
    v_idea.title,
    v_idea.problem,
    v_idea.solution,
    'in_progress',
    v_idea.tech_stack,
    coalesce(v_idea.author_id, auth.uid()),
    auth.uid()
  )
  returning * into v_project;

  insert into public.project_members (project_id, profile_id, role)
  values (v_project.id, coalesce(v_idea.author_id, auth.uid()), 'project_lead')
  on conflict (project_id, profile_id) do nothing;

  update public.ideas
  set status = 'promoted', promoted_project_id = v_project.id, updated_at = now()
  where id = p_idea_id;

  return v_project;
end;
$$;
