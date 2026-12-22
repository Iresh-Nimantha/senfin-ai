# Production Readiness Report

**Date:** 2026-12-22  
**Application:** Senfin AI CDS Onboarding Assistant  
**UI & Auth Architecture Status:** **READY IN CODE**  
**Full Live Financial Onboarding Status:** **GATED (HOLD)**

This report separates what is complete and verified in the application repository from external production gates that must be completed before opening live CDS onboarding to applicants.

## 1. Ready & Verified in Code (UI, Auth Architecture & Hardening)

- **Supabase Google OAuth (PKCE) architecture:**
  - Single standalone-browser PKCE redirect flow using `HttpOnly; SameSite=Lax` verifier cookies and `Cache-Control: no-store`.
  - Embedded iframe detection surfaces **"Open in Browser to Sign In"** targeting the trusted standalone app origin instead of broken popups or cross-window transfers.
  - Zero `window.open`, `window.closed`, or `postMessage` token-transfer patterns remain in `src/` or `server/`.
  - `/api/dev/auth-diagnostics` exposes only safe booleans and `appOrigin`, and returns HTTP `404` when `NODE_ENV=production`.
- **Profile synchronization & server-verified email reuse:**
  - Uses Supabase Auth as the authoritative identity source for UUID, verified email, display name, and avatar; queries only existing `public.profiles` columns (`id`, `full_name`, `phone_e164`, `phone_verified_at`, `preferred_language`, `created_at`, `updated_at`).
  - `ValidatedCallerSession.emailVerified` is derived strictly from server-confirmed email timestamps (`email_confirmed_at` / `confirmed_at`), never editable metadata, and flows through questionnaire generation, Phase 13 routes, validation service, and Phase 15 context builders so verified Google emails are reused automatically without forcing immediate mobile OTP.
- **Production-ready UI & UX:**
  - Official 4-color Google mark, smooth `motion/react` sidebar collapse/drawer, real DB-backed conversation loading (mock conversations and notifications removed), contextual composer attachment control, smart sticky-bottom scrolling, clean user-facing security copy (internal jargon removed), and `ProfileMenu` `Privacy settings` entry wired to `SettingsDialog`.
  - Dev-only UI gallery and internal readiness controls gated behind `import.meta.env.DEV`.
  - 9 heavy dialogs lazy-split via `React.lazy()` (~`441 kB` raw / ~`111 kB` gzip removed from initial load).
- **Automated verification & hygiene:**
  - **Dependency audit (`bun audit`):** `0` vulnerabilities found across `457` packages.
  - **Typecheck (`tsc --noEmit`):** `0` errors.
  - **Unit & integration tests:** `179/179` passed (`0` failed).
  - **Production build (`npm run build`):** Succeeded (`1.09s` Vite client, `93ms` esbuild `server.js`).
  - **Runtime & HTTP checks:** `/api/health` (`200 ok`), `/api/health/ready` (`200 ready`), `/api/auth/session` (`signed_out`, `supabaseAuthConfigured: true`), `/api/auth/url?next=/` (`200`, `Cache-Control: no-store`, `HttpOnly; SameSite=Lax`), unauthenticated `/api/profile` (`401`), `/api/conversations` (`401`), `/api/onboarding/submit` (`403`).
  - **Browser verification (`playwright-cli`):** `0` console errors/warnings; `0` horizontal/header overflow across all 8 viewports (`320px`–`1920px`); skip link, `<main>` landmark, `lang="en"`, dark mode, and contextual composer all confirmed.

## 2. Gated Before Full Live Production Onboarding

Live financial onboarding remains safely disabled behind environment flags (`liveOnboardingEnabled: false`, `documentUploadsEnabled: false`) until the external items in [`docs/remaining-blockers.md`](./remaining-blockers.md) are completed:

- Standalone browser verification of interactive Google OAuth sign-in, reload persistence, and sign-out against Supabase Redirect URLs.
- Live Supabase schema/RLS audit and execution of ordered migration drafts under `supabase/`.
- Live SMS OTP provider, external CSE/CDS API, notification delivery channels, and regulatory/privacy approvals.
- Real-device assistive-technology accessibility testing and deployed Core Web Vitals measurement.

See [`docs/remaining-blockers.md`](./remaining-blockers.md) and [`docs/final-release-gates.md`](./final-release-gates.md) for the actionable checklist.
