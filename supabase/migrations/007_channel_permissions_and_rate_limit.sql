-- ============================================================================
-- VANTAGE11 CHANNELS — MIGRATION 007
-- Steward & Founder can edit/remove channels;
-- Every approved member can create channels, with Builders capped at 2 per 24h.
-- ============================================================================

alter table public.idea_channels
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists is_default boolean not null default false;

-- Steward & Founder can edit (update) and remove (delete) channels
drop policy if exists "Steward or founder can update idea channels" on public.idea_channels;
create policy "Steward or founder can update idea channels"
  on public.idea_channels for update
  using (public.is_vantage_steward())
  with check (public.is_vantage_steward());

drop policy if exists "Steward or founder can delete idea channels" on public.idea_channels;
create policy "Steward or founder can delete idea channels"
  on public.idea_channels for delete
  using (public.is_vantage_steward());

-- Enforce max 2 channels per 24 hours for Builders (Stewards & Founder unlimited)
create or replace function public.enforce_idea_channel_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_recent_count integer;
begin
  if v_uid is not null then
    new.created_by := v_uid;
  end if;

  if v_uid is not null and not public.is_vantage_steward() then
    select count(*)
      into v_recent_count
    from public.idea_channels
    where created_by = v_uid
      and created_at >= now() - interval '24 hours';

    if v_recent_count >= 2 then
      raise exception 'Daily channel limit reached: Builders can create at most 2 channels per 24 hours.'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_idea_channel_rate_limit on public.idea_channels;
create trigger trg_idea_channel_rate_limit
  before insert on public.idea_channels
  for each row execute function public.enforce_idea_channel_rate_limit();
