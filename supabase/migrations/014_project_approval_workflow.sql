-- ============================================================================
-- VANTAGE11 PROJECT APPROVALS — MIGRATION 014
-- Builders submit new projects as `pending` for Admin/Steward approval.
-- Stewards & Founder/Admin launch projects directly (`approved`) and can
-- approve/reject pending Builder projects; approved creators auto-enter.
-- ============================================================================

alter table public.projects
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('pending', 'approved', 'rejected')),
  add column if not exists approval_reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists approval_reviewed_at timestamptz;

-- 1. Enforce approval_status on INSERT:
--    Steward or Founder -> 'approved'; Builder -> 'pending'
create or replace function public.enforce_project_creation_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    new.created_by := v_uid;
    new.lead_id := coalesce(new.lead_id, v_uid);
    if public.is_vantage_steward() then
      new.approval_status := 'approved';
    else
      new.approval_status := 'pending';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_project_approval on public.projects;
create trigger trg_enforce_project_approval
  before insert on public.projects
  for each row execute function public.enforce_project_creation_approval();

-- 2. Auto-enter creator into project_members when project is approved
create or replace function public.auto_enter_approved_project()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.approval_status = 'approved' and new.created_by is not null then
    insert into public.project_members (project_id, profile_id, role)
    values (
      new.id,
      new.created_by,
      case
        when exists (
          select 1 from public.profiles p
          where p.id = new.created_by
            and (p.is_admin = true or p.global_role in ('founder', 'steward'))
        ) then 'project_lead'
        else 'builder'
      end
    )
    on conflict (project_id, profile_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_enter_approved_project on public.projects;
create trigger trg_auto_enter_approved_project
  after insert or update of approval_status on public.projects
  for each row execute function public.auto_enter_approved_project();

-- 3. Projects SELECT RLS: approved projects visible to all approved members;
--    pending/rejected visible to creator, Stewards, and Founder/Admin.
drop policy if exists "Approved members can view projects" on public.projects;
create policy "Approved members can view projects"
  on public.projects for select
  using (
    (public.is_approved_member() and approval_status = 'approved')
    or auth.uid() = created_by
    or public.is_vantage_steward()
  );

-- 4. RPC for Founder/Admin or Steward to approve/reject a pending project
create or replace function public.review_project_proposal(
  p_project_id uuid,
  p_decision text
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
    values (v_proj.id, v_proj.created_by, 'builder')
    on conflict (project_id, profile_id) do nothing;
  end if;

  return v_proj;
end;
$$;
