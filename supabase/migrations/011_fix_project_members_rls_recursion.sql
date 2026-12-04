-- ============================================================================
-- VANTAGE11 FIX — MIGRATION 011
-- Fix 42P17 infinite recursion in `public.project_members` RLS policy for
-- non-admin members by replacing the self-referencing `FOR ALL` policy with
-- SECURITY DEFINER `is_project_lead(project_id)` write policies.
-- ============================================================================

drop policy if exists "Admin or project lead manages project members" on public.project_members;

drop policy if exists "Approved members view project memberships" on public.project_members;
create policy "Approved members view project memberships"
  on public.project_members for select
  using (public.is_approved_member());

drop policy if exists "Founder or project lead inserts project members" on public.project_members;
create policy "Founder or project lead inserts project members"
  on public.project_members for insert
  with check (public.is_project_lead(project_id));

drop policy if exists "Founder or project lead updates project members" on public.project_members;
create policy "Founder or project lead updates project members"
  on public.project_members for update
  using (public.is_project_lead(project_id))
  with check (public.is_project_lead(project_id));

drop policy if exists "Founder or project lead deletes project members" on public.project_members;
create policy "Founder or project lead deletes project members"
  on public.project_members for delete
  using (public.is_project_lead(project_id));
