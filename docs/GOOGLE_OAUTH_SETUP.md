# Google OAuth Production Setup Guide — Vantage11

This guide covers the exact manual configuration required in **Google Cloud Console** and **Supabase Dashboard** for production Google OAuth.

> **Security Note:** Never put `GOOGLE_CLIENT_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` in `.env` or any `VITE_*` frontend variable. Store the Google Client Secret **only** inside Supabase Dashboard → Authentication → Providers → Google.

---

## 1. Google Cloud Console Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select or create your project.
2. **OAuth Consent Screen** (**APIs & Services → OAuth consent screen**):
   - Choose **External** (or Internal if restricted to a Google Workspace org).
   - App name: `Vantage11`
   - User support email & developer contact email: `vantage6174@gmail.com`
   - Scopes: add `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`.
   - **Publishing status**: While in **Testing**, add your test Gmail addresses under **Test users**; switch to **In production** before opening to all ~100 community members.
3. **Create OAuth 2.0 Client ID** (**APIs & Services → Credentials → Create Credentials → OAuth client ID → Web application**):
   - **Authorized JavaScript origins**:
     - `http://localhost:5173` (local dev)
     - `https://<your-staging-domain>` (staging, if used)
     - `https://<your-production-domain>` (e.g., `https://vantage11.vercel.app`)
   - **Authorized redirect URIs**:
     - `https://<your-supabase-project-ref>.supabase.co/auth/v1/callback`
4. Copy the generated **Client ID** and **Client Secret**.

---

## 2. Supabase Dashboard Setup

1. Open your project in [Supabase Dashboard](https://supabase.com/dashboard).
2. Go to **Authentication → Providers → Google**:
   - Enable **Google**.
   - Paste your Google **Client ID** and **Client Secret**.
   - Click **Save**.
3. Go to **Authentication → URL Configuration**:
   - **Site URL**: `https://<your-production-domain>` (e.g., `https://vantage11.vercel.app`)
   - **Additional Redirect URLs** (add all applicable environments):
     - `http://localhost:5173`
     - `http://localhost:4173`
     - `https://<your-staging-domain>/**`
     - `https://<your-production-domain>/**`
     - `vantage11://auth/callback` *(Tauri macOS desktop deep-link)*
     - `tauri://localhost` *(Tauri desktop WebView)*
4. **Apply SQL Migrations**:
   - Run migrations `001` through `005` in `supabase/migrations/` in order.
   - Verify `vantage6174@gmail.com` is the sole admin in `public.is_vantage_admin()` and `public.handle_new_user()`.

---

## 3. Frontend Environment Variables (`.env`)
Copy `.env.example` to `.env`:
```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
VITE_ADMIN_EMAIL=vantage6174@gmail.com
```
