# Vantage11 — Production Backend, Deployment & Operations Guide

## 1. Environment Variables
Create `.env` from `.env.example`:
- `VITE_SUPABASE_URL` — Supabase Project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase public anon key (safe for browser; **never** expose `SUPABASE_SERVICE_ROLE_KEY` to the client)
- `VITE_ADMIN_EMAIL` — `vantage6174@gmail.com`

For Edge Functions (`supabase secrets set`):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `VANTAGE_ADMIN_EMAIL=vantage6174@gmail.com`

---

## 2. Sequential Database Migrations
Apply the migrations in order via Supabase CLI (`supabase db push`) or the SQL Editor:
1. `supabase/migrations/001_vantage_schema.sql` — Core tables, `handle_new_user()` trigger, base RLS & Realtime
2. `supabase/migrations/002_vantage_ux_upgrade.sql` — Replies, reactions, DMs, `#general` channel
3. `supabase/migrations/003_production_backend.sql` — `rejected` status, `project_members`, `idea_votes`, `chat_channels`, `channel_members`, `direct_conversations`, `message_reactions`, `message_attachments`, `notifications`, `audit_logs`, `community_directory` view, indexes & RLS
4. `supabase/migrations/004_storage_and_rpcs.sql` — Private `vantage-attachments` Storage bucket + RLS, chat rate limiting, and atomic RPCs (`admin_set_member_status`, `admin_verify_task`, `admin_set_contribution_override`, `toggle_idea_vote`, `get_or_create_direct_conversation`, `promote_idea_to_project`)

---

## 3. Deploy Edge Functions & Google OAuth
```bash
supabase functions deploy vantage-admin-action
supabase functions deploy vantage-notify
```
In Supabase Dashboard → **Authentication → Providers → Google**, configure your Google OAuth Client ID/Secret and add your local + production Vercel URLs to **Redirect URLs**.

---

## 4. Backup & Rollback Strategy
- **Backups**: Enable **Point-in-Time Recovery (PITR)** or daily automated PostgreSQL snapshots in Supabase Dashboard → Settings → Database.
- **Pre-migration Snapshot**: Run `pg_dump --schema=public` before applying new migrations in production.
- **Rollback**:
  - Migrations `003` and `004` are additive (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`). To roll back Edge Functions, redeploy the previous tag via `supabase functions deploy`. For schema rollback, restore from the pre-migration `pg_dump` or PITR timestamp.
