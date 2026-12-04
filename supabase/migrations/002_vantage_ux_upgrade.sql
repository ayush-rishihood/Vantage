-- ============================================================================
-- VANTAGE COMMUNITY PLATFORM — MILESTONE 1 ADDITIVE UX & REALTIME MIGRATION
-- Strictly additive & idempotent upgrade on top of 001_vantage_schema.sql
-- ============================================================================

-- 1. ADDITIVE CHAT COLUMNS (Replies, Reactions, 1:1 DMs, Edits)
alter table public.chat_messages
  add column if not exists reply_to_id uuid references public.chat_messages(id) on delete set null,
  add column if not exists reactions jsonb not null default '{}'::jsonb,
  add column if not exists recipient_id uuid references public.profiles(id) on delete cascade,
  add column if not exists edited_at timestamptz;

alter table public.chat_messages
  alter column channel_id drop not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chat_messages_target_check'
      and conrelid = 'public.chat_messages'::regclass
  ) then
    alter table public.chat_messages
      add constraint chat_messages_target_check
      check (channel_id is not null or recipient_id is not null);
  end if;
end
$$;

create index if not exists idx_chat_messages_channel_created
  on public.chat_messages (channel_id, created_at asc)
  where channel_id is not null;

create index if not exists idx_chat_messages_dm_created
  on public.chat_messages (recipient_id, author_id, created_at asc)
  where recipient_id is not null;

create index if not exists idx_chat_messages_reply_to
  on public.chat_messages (reply_to_id)
  where reply_to_id is not null;

-- 2. DEFAULT #general CHANNEL & is_default FLAG
alter table public.idea_channels
  add column if not exists is_default boolean not null default false;

insert into public.idea_channels (slug, name, description, is_default)
values (
  'general',
  'General',
  'Community lounge, daily updates, and quick member conversations',
  true
)
on conflict (slug) do nothing;

update public.idea_channels
set is_default = true
where slug = 'general' and is_default = false;

-- 3. ADD idea_channels TO SUPABASE REALTIME PUBLICATION
do $$
begin
  alter publication supabase_realtime add table public.idea_channels;
exception
  when duplicate_object then null;
end
$$;

-- 4. TIGHTEN chat_messages RLS FOR 1:1 DM PRIVACY & SAFE REACTION/CONTENT UPDATES
drop policy if exists "Approved members can view chat messages" on public.chat_messages;
drop policy if exists "Approved members can view channels and own DMs" on public.chat_messages;
create policy "Approved members can view channels and own DMs"
  on public.chat_messages for select
  using (
    public.is_approved_member()
    and (
      recipient_id is null
      or author_id = auth.uid()
      or recipient_id = auth.uid()
    )
  );

drop policy if exists "Approved members can send chat messages" on public.chat_messages;
drop policy if exists "Approved members can send channels and DMs" on public.chat_messages;
create policy "Approved members can send channels and DMs"
  on public.chat_messages for insert
  with check (
    public.is_approved_member()
    and auth.uid() = author_id
    and (
      (channel_id is not null and recipient_id is null)
      or (recipient_id is not null and channel_id is null)
    )
  );

drop policy if exists "Approved members can update viewable chat messages" on public.chat_messages;
create policy "Approved members can update viewable chat messages"
  on public.chat_messages for update
  using (
    public.is_approved_member()
    and (
      recipient_id is null
      or author_id = auth.uid()
      or recipient_id = auth.uid()
    )
  )
  with check (
    public.is_approved_member()
    and (
      recipient_id is null
      or author_id = auth.uid()
      or recipient_id = auth.uid()
    )
  );

create or replace function public.guard_chat_message_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.id is distinct from old.id
    or new.channel_id is distinct from old.channel_id
    or new.idea_id is distinct from old.idea_id
    or new.author_id is distinct from old.author_id
    or new.recipient_id is distinct from old.recipient_id
    or new.reply_to_id is distinct from old.reply_to_id
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Immutable chat_messages fields cannot be modified'
      using errcode = '42501';
  end if;

  if auth.uid() is not null
    and (new.content is distinct from old.content or new.edited_at is distinct from old.edited_at)
    and auth.uid() is distinct from old.author_id
    and not public.is_vantage_admin()
  then
    raise exception 'Only the message author can edit content'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_chat_message_update on public.chat_messages;
create trigger trg_guard_chat_message_update
  before update on public.chat_messages
  for each row execute procedure public.guard_chat_message_update();

-- 5. ALIGN project_tasks DELETE POLICY WITH SOLE ADMIN OR PROJECT LEAD/CREATOR
drop policy if exists "Sole admin or lead can delete tasks" on public.project_tasks;
create policy "Sole admin or lead can delete tasks"
  on public.project_tasks for delete
  using (
    public.is_vantage_admin()
    or (
      public.is_approved_member()
      and exists (
        select 1
        from public.projects p
        where p.id = project_id
          and (p.lead_id = auth.uid() or p.created_by = auth.uid())
      )
    )
  );
