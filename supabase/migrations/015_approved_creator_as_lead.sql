-- ============================================================================
-- VANTAGE11 PROJECT APPROVALS — MIGRATION 015
-- When a Builder's project proposal is approved:
-- 1. Admin/Steward can approve as Open for all (default) or Closed.
-- 2. The suggesting Builder automatically enters as `project_lead` (Team Lead),
--    which the Admin/Founder can later edit to `builder` (Team Member).
-- ============================================================================

create or replace function public.auto_enter_approved_project()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.approval_status = 'approved' and new.created_by is not null then
    insert into public.project_members (project_id, profile_id, role)
    values (new.id, new.created_by, 'project_lead')
    on conflict (project_id, profile_id) do nothing;
  end if;
  return new;
end;
$$;

create or replace function public.review_project_proposal(
  p_project_id uuid,
  p_decision text,
  p_is_public boolean default true
)
returns public.projects
language plpgsql
security definer
set search_path = public
as $$
declare
  v_proj public.projects;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision: %', p_decision;
  end if;

  if not public.is_vantage_steward() then
    raise exception 'Forbidden: Founder or Steward privileges required.';
  end if;

  update public.projects
  set approval_status = p_decision,
      is_public = case when p_decision = 'approved' then coalesce(p_is_public, true) else is_public end,
      approval_reviewed_by = auth.uid(),
      approval_reviewed_at = now(),
      updated_at = now()
  where id = p_project_id
  returning * into v_proj;

  if not found then
    raise exception 'Project not found.';
  end if;

  if p_decision = 'approved' and v_proj.created_by is not null then
    insert into public.project_members (project_id, profile_id, role)
    values (v_proj.id, v_proj.created_by, 'project_lead')
    on conflict (project_id, profile_id) do update set
      role = 'project_lead';
  end if;

  return v_proj;
end;
$$;
