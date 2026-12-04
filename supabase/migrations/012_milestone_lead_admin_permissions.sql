-- ============================================================================
-- VANTAGE11 MILESTONES — MIGRATION 012
-- Only Founder/Admin and the project's Project Lead can edit, verify/confirm,
-- or delete milestones (including milestones completed by other members).
-- ============================================================================

-- 1. Allow Founder/Admin or Project Lead to delete milestones on their project
drop policy if exists "Sole admin or lead can delete tasks" on public.project_tasks;
create policy "Sole admin or lead can delete tasks"
  on public.project_tasks for delete
  using (public.is_vantage_admin() or public.is_project_lead(project_id));

-- 2. Update admin_verify_task RPC so Founder/Admin OR that project's Project Lead can verify/confirm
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
  v_project_id uuid;
  updated_task public.project_tasks;
begin
  select project_id into v_project_id
  from public.project_tasks
  where id = target_task_id;

  if v_project_id is null then
    raise exception 'Task not found.';
  end if;

  if not (public.is_vantage_admin() or public.is_project_lead(v_project_id)) then
    raise exception 'Forbidden: Admin or Project Lead privileges required.';
  end if;

  update public.project_tasks
  set
    verified_by_admin = verified,
    verified_by = case when verified then auth.uid() else null end,
    verified_at = case when verified then now() else null end,
    updated_at = now()
  where id = target_task_id
  returning * into updated_task;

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
