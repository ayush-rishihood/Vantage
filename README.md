# Vantage11 — Community SaaS Platform & Installable PWA

Vantage11 is a local-first, installable Progressive Web App (PWA) for a ~100-member engineering and product community. It combines a **Profile-first Member Hub**, **Channels & 1:1 Direct Messaging**, **Projects & Weighted Contribution Calculator**, **Community Skill Radar**, and a **Single-Admin Approval Gate** (`vantage6174@gmail.com`).

---

## Architecture

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS + Framer Motion + Lucide Icons
- **Backend & Realtime**: Direct Supabase (PostgreSQL + Google OAuth + Row-Level Security + Realtime subscriptions)
- **Offline-First**: IndexedDB (`idb`) snapshot cache + serialized **Offline Mutation Outbox** (`src/lib/offlineDb.ts`, `src/hooks/useVantageStore.ts`)
- **Local Preview Mode**: Runs out-of-the-box without `.env` keys using seeded personas; switches to live Supabase when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured.
- **Native macOS Distribution**: A Tauri 2 desktop wrapper in `src-tauri/` packages the same app as a macOS `.app` and `.dmg`; the PWA remains the zero-download install option for browsers and phones.

---

## Cross-Platform PWA Install Flow

Vantage11 is installable directly from the browser (not a `.dmg` or App Store binary):

- **Configuration**: `vite.config.ts` (`vite-plugin-pwa`) generates `manifest.webmanifest`, Workbox Service Worker (`sw.js`), `navigateFallback: '/index.html'`, `192x192` / `512x512` / `maskable` icons, and **App Shortcuts** (`/?tab=profile`, `/?tab=chat`, `/?tab=projects`, `/?tab=community`).
- **Platform Detection & Guided Sheet** (`src/hooks/useThemeAndPwa.ts`, `src/components/InstallAppModal.tsx`):
  - **Chrome / Edge Desktop & Android**: Captures `beforeinstallprompt` and triggers the native install dialog on click.
  - **iPhone / iPad Safari**: Displays a step-by-step **Share → Add to Home Screen** guide.
  - **macOS Safari**: Displays **File → Add to Dock** instructions.
  - **Installed Detection**: Checks `(display-mode: standalone)` and `navigator.standalone` to hide install CTAs once installed.

## Native macOS Download

For people who prefer a conventional Mac app download, build and distribute the Tauri `.dmg`:

```bash
npm run tauri:build
```

On Apple Silicon, the installable disk image is produced at `src-tauri/target/release/bundle/dmg/`. Open the `.dmg`, drag **Vantage11** into **Applications**, then launch it normally from Finder, Spotlight, or the Dock. The detailed build, code-signing, and notarization steps are in `src-tauri/README.md`.

Before sharing the `.dmg` with other people, sign and notarize it using an Apple Developer ID. An unsigned build is suitable only for local testing because macOS Gatekeeper will warn recipients.

---

## Dual-Theme Canvas & Glass-Art Architecture

- **Design Tokens (`src/index.css`, `src/components/ui/GlassPrimitives.tsx`)**:
  - Physical layered glass surfaces (`.vantage-card`, `.vantage-glass`) with `backdrop-filter: blur(18–20px) saturate(165%)`, refraction gradients, hairline borders, and top specular highlights.
  - Pre-paint theme initialization script in `index.html` prevents flash of unstyled content.
- **Light Theme — *Glacier Glass* (`data-theme="sumi"`)**:
  - Pale-water `#F6F9FE` base with rotating pale-blue liquid plumes and an organic **ice fracture & repair** `<canvas>` animation (`src/components/ThemeBackdrop.tsx`) plus subtle pointer parallax/ripple.
- **Dark Theme — *Obsidian Lava* (`data-theme="portal"`)**:
  - Volcanic `#05060B` base with slow magma currents (crimson, ember orange, muted violet, indigo), architectural grid lines, and a restrained **Vantage V** watermark.
- **Performance & Accessibility**: DPR capped at `2`, automatic pause on `document.hidden`, full `prefers-reduced-motion` static fallback, and `:focus-visible` keyboard rings.

---

## Setup & Verification

### 1. Local Development
```bash
npm install
npm run dev
```

### 2. Production Build & Typecheck
```bash
npm run build
npm run preview
```

### 3. Automated E2E Tests (Desktop + Mobile)
```bash
npx playwright test e2e/tier1-auth-profile-theme.spec.ts
```

### 4. Manual Verification Checklist
1. **Light & Dark Themes**: Toggle between **Glacier Glass** and **Obsidian Lava**; confirm ice fracture/repair in light mode, magma currents + Vantage V watermark in dark mode, and crisp text contrast.
2. **Reduced Motion**: Enable OS/DevTools `prefers-reduced-motion: reduce`; verify canvas renders a calm static frame.
3. **Offline Mode**: Go offline in DevTools, edit your profile or send a chat message, reload the page, then restore network and verify queued mutations sync.
4. **PWA Install**: Click **Install Vantage11** in the sidebar or mobile account menu to verify the native prompt (Chromium) or Safari/iOS/macOS Dock instructions.
