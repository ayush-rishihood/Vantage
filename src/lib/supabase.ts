import { createClient } from '@supabase/supabase-js';

export const ADMIN_EMAIL = (
  import.meta.env.VITE_ADMIN_EMAIL || 'vantage6174@gmail.com'
).toLowerCase();

/** Toggle Chat & DMs feature (disabled for now to keep Supabase free-tier load low). */
export const ENABLE_CHAT = false;

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes('your-project-id');

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
