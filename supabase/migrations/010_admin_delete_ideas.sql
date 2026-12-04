-- ============================================================================
-- VANTAGE11 IDEAS — MIGRATION 010
-- Allow Sole Admin / Founder (vantage6174@gmail.com) to delete any pitched idea.
-- ============================================================================

drop policy if exists "Sole admin or founder can delete ideas" on public.ideas;
create policy "Sole admin or founder can delete ideas"
  on public.ideas for delete
  using (public.is_vantage_admin() or public.is_vantage_founder());
