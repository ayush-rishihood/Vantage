-- ============================================================================
-- VANTAGE11 PRODUCTION HARDENING — MIGRATION 005
-- Idempotent Google OAuth trigger, reason-aware Admin RPC, and RLS tightening
-- ============================================================================

-- 1. Idempotent Google OAuth profile provisioning (handles incomplete metadata safely)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_sole_admin boolean;
  safe_email text;
  safe_name text;
  safe_avatar text;
begin
  safe_email := lower(coalesce(new.email, ''));
  is_sole_admin := safe_email = 'vantage6174@gmail.com';
  safe_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(safe_email, '@', 1), ''),
    'Vantage Member'
  );
  safe_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), ''),
    ''
  );

  insert into public.profiles (
    id, email, full_name, avatar_url, role_title, status, is_admin
  )
  values (
    new.id,
    safe_email,
    safe_name,
    safe_avatar,
    case when is_sole_admin then 'Founder & Admin' else 'Community Builder' end,
    case when is_sole_admin then 'approved' else 'pending' end,
    is_sole_admin
  )
  on conflict (id) do update set
    email = excluded.email,
    avatar_url = case
      when coalesce(public.profiles.avatar_url, '') = '' then excluded.avatar_url
      else public.profiles.avatar_url
    end,
    is_admin = is_sole_admin,
    status = case when is_sole_admin then 'approved' else public.profiles.status end,
    updated_at = now();

  return new;
end;
$$;

-- 2. Harden profiles self-update RLS so members cannot alter status, is_admin, impact_score, or email
drop policy if exists "Users can update own non-privileged profile fields" on public.profiles;
create policy "Users can update own non-privileged profile fields"
  on public.profiles for update
  using (auth.uid() = id and status = 'approved')
  with check (
    auth.uid() = id
    and status = 'approved'
    and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid())
    and impact_score = (select p.impact_score from public.profiles p where p.id = auth.uid())
    and email = (select p.email from public.profiles p where p.id = auth.uid())
  );

-- 3. Reason-aware Sole Admin Member Status RPC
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
    jsonb_build_object(
      'email', updated_profile.email,
      'status', new_status,
      'reason', coalesce(p_reason, '')
    )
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
