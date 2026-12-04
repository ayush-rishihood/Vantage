-- ============================================================================
-- VANTAGE11 PROFILES — MIGRATION 013
-- Add WhatsApp / preferred message link (`contact_link`) and phone number (`phone`)
-- to `public.profiles` for direct messaging & calling from Community profiles.
-- ============================================================================

alter table public.profiles
  add column if not exists contact_link text not null default '',
  add column if not exists phone text not null default '';
