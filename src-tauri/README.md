# Vantage11 — Tauri 2 Desktop Wrapper (macOS Apple Silicon & Intel)

> **Primary Install Path:** The **Progressive Web App (PWA)** remains the primary install path for iPhone, iPad, Android, and desktop browsers. Use this Tauri 2 wrapper only when distributing a standalone macOS `.app` / `.dmg`.

---

## 1. Prerequisites
1. Install Rust via `rustup`:
   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   ```
2. Add both macOS architecture targets:
   ```bash
   rustup target add aarch64-apple-darwin x86_64-apple-darwin
   ```
3. Regenerate `.icns` / `.png` app icons from the approved Vantage mark before a desktop build:
   ```bash
   npx tauri icon public/vantage-logo-512.png
   ```

---

## 2. Supabase Google OAuth Redirects
In **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**, add:
- `vantage11://auth/callback` (deep-link scheme registered in `src-tauri/tauri.conf.json`)
- `tauri://localhost`
- `http://localhost:5173` (local dev)
- Your production Vercel URL

---

## 3. Security Hardening Included
- `withGlobalTauri: false` (no global Tauri injection into untrusted contexts).
- Strict Content Security Policy (`security.csp`) restricting connections to `'self'`, Google Fonts, Google OAuth, and `https://*.supabase.co` / `wss://*.supabase.co`.
- Least-privilege capability (`src-tauri/capabilities/default.json`) allowing only `core:default` and `https://` external URLs via `shell:allow-open`.

---

## 4. Building Signed & Notarized `.dmg` Releases

### Local Development
```bash
npm run tauri:dev
```

### Unsigned Local Builds
```bash
# Apple Silicon
npx tauri build --target aarch64-apple-darwin

# Intel
npx tauri build --target x86_64-apple-darwin

# Universal Binary (Apple Silicon + Intel)
npm run tauri:build:universal
```

### Signed & Notarized Production `.dmg` (Apple Developer ID)
Export your Apple Developer credentials before running `npm run tauri:build:universal`:
```bash
export APPLE_SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export APPLE_ID="your-apple-id@example.com"
export APPLE_PASSWORD="app-specific-password"
export APPLE_TEAM_ID="YOUR_TEAM_ID"

npm run tauri:build:universal
```
Tauri 2 automatically signs the `.app` and `.dmg`, submits to Apple's notary service (`notarytool`), and staples the notarization ticket. Output bundles are written to `src-tauri/target/universal-apple-darwin/release/bundle/dmg/`.
