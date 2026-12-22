# Phase 04 Verification Report

## Scope & Disclosures

- **Runtime environment**: Vite 8 + React 19 + Express 4 (`server.ts`) with `@supabase/supabase-js` and `@supabase/ssr`. Next.js App Router is not hosted in this container runtime.
- **Real Supabase Auth**: Connects directly to `https://iuaezgsihmpenjtswzwa.supabase.co` with PKCE (`flowType: 'pkce'`), iframe-safe cookies (`HttpOnly; Secure; SameSite=None` on HTTPS preview iframes, `SameSite=Lax` on plain-HTTP localhost), and strict `Origin` CSRF validation on cookie-authenticated mutations.
- **Zero mock authentication**: All normal application profile, avatar, email, and verification views read strictly from verified server endpoints (`/api/auth/session`, `/api/profile`, `/api/assistant/context`).
- **Live Google OAuth note**: `GET /api/auth/url` returned HTTP `200` with a real PKCE authorization URL pointing to `iuaezgsihmpenjtswzwa.supabase.co` and callback `https://ais-dev-cm27l4pq67g56xgk46sao7-271845668940.asia-southeast1.run.app/auth/callback`. Interactive Google sign-in consent cannot be automated in headless Chromium; configure both callback URLs below in Supabase Auth to test the live round-trip.

## Automated Checks

| Check | Result |
| --- | --- |
| Unit & security tests (`core`, `phase02`, `phase03`, `phase04`) | **31 / 31 passed** |
| Production build (`compile_applet`) | **Succeeded** |
| Strict TypeScript check (`tsc --noEmit` via `lint_applet`) | **Passed (0 errors)** |

## Live HTTP Integration Verification

| Endpoint | Verified Behavior |
| --- | --- |
| `GET /api/auth/session` | `200` (`signed_out`, `supabaseAuthConfigured: true`, sets `HttpOnly` `senfin_guest_sid`, `limit: 3`) |
| `GET /api/profile` (unauthenticated) | `401` |
| `GET /api/applications/current` (unauthenticated) | `401` |
| `PATCH /api/profile` (missing / untrusted `Origin`) | `403` |
| `PATCH /api/profile` (`phone_verified_at` tampering) | `400` |
| `POST /api/auth/logout` (missing `Origin`) | `403` |
| `POST /api/guest/claim` (missing `Origin` / unauthenticated) | `403` / `401` |
| `GET /auth/callback` & `/auth/callback/` (missing code) | `400` minimal HTML with `OAUTH_AUTH_ERROR` `postMessage` |
| `GET /api/assistant/context` | `200`, 4 guest suggestions, zero PII keys |
| `GET /api/auth/url` | `200`, real `iuaezgsihmpenjtswzwa.supabase.co` PKCE OAuth URL |

## Browser Verification (`playwright-cli` / Headless Chromium)

- `hasFakePreviewGuest: false`, `hasSignInBtn: true`, `guestAvatarInitial: "G"`
- `guestCookieSet: true` (`HttpOnly` `senfin_guest_sid`), `guestCookieSurvivesReload: true`
- `authDialogVisible: true`, `googleBtnEnabled: true`, `callbackShown: true`
- `settingsGuestProfileClean: true` (read-only unverified statuses, no fabricated names or fake OTP)
- `overflow390: false`, `consoleErrors: []`, `pageErrors: []`
- Visual screenshots reviewed: `.playwright-cli/p4-desktop-guest.png`, `.playwright-cli/p4-auth-dialog.png`.

## Remaining External Setup / Blockers

- Register both callback URLs in Supabase Dashboard (**Authentication → URL Configuration → Redirect URLs**):
  - `https://ais-dev-cm27l4pq67g56xgk46sao7-271845668940.asia-southeast1.run.app/auth/callback`
  - `https://ais-pre-cm27l4pq67g56xgk46sao7-271845668940.asia-southeast1.run.app/auth/callback`
- Complete a manual Google sign-in round-trip on the HTTPS preview URL with an authorized Google account.
- Phone OTP verification remains intentionally deferred to Phase 05.
