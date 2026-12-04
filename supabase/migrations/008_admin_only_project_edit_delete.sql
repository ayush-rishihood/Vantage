-- ============================================================================
-- VANTAGE11 PROJECTS — MIGRATION 008
-- Restrict project editing (UPDATE) and deletion (DELETE) strictly to
-- Sole Admin / Founder (vantage6174@gmail.com).
-- ============================================================================

drop policy if exists "Approved members can update projects" on public.projects;
drop policy if exists "Sole admin or founder can update projects" on public.projects;
create policy "Sole admin or founder can update projects"
  on public.projects for update
  using (public.is_vantage_admin() or public.is_vantage_founder())
  with check (public.is_vantage_admin() or public.is_vantage_founder());

drop policy if exists "Sole admin can delete projects" on public.projects;
create policy "Sole admin can delete projects"
  on public.projects for delete
  using (public.is_vantage_admin() or public.is_vantage_founder());
