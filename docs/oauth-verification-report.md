# OAuth Verification Report

**Date**: 2026-12-22
**Supabase Project Reference**: `iuaezgsihmpenjtswzwa` (`https://iuaezgsihmpenjtswzwa.supabase.co`)
**Development App Origin**: `https://ais-dev-jg34i4hblweaantlhonsyo-148240019079.asia-southeast1.run.app`

## Verified Checks (Automated & Live Runtime)

| Check | Result | Evidence |
|---|---|---|
| `GET /api/auth/session` (unauthenticated) | Pass | Returns `{ status: "signed_out", authenticated: false, supabaseAuthConfigured: true, oauthCallbackUrl: "https://ais-dev-jg34i4hblweaantlhonsyo-148240019079.asia-southeast1.run.app/auth/callback" }` with `Cache-Control: no-store`. |
| `GET /api/auth/url?next=/` | Pass | Returns HTTP `200`, `Cache-Control: no-store`, valid `HttpOnly; SameSite=Lax` PKCE verifier cookies (redacted), and redirects to `iuaezgsihmpenjtswzwa.supabase.co` with `provider=google`. |
| `GET /api/dev/auth-diagnostics?embedded=false` | Pass | Returns strictly boolean readiness fields + trusted `appOrigin` (`callbackRouteAvailable: true`, `authInitCompleted: true`), zero secrets/tokens/PII. Returns HTTP `404` when `NODE_ENV=production`. |
| Protected API enforcement | Pass | `GET /api/profile` → `401`, `GET /api/conversations` → `401`, `POST /api/onboarding/submit` → `403`. |
| Popup/token anti-pattern scan | Pass | Zero `window.open`, `window.closed`, `postMessage`, or `localStorage` auth token usage in `src/` or `server/`. |
| Embedded preview fallback UI | Pass | `AuthDialog` renders **"Open in Browser to Sign In"** pointing to the standalone trusted app origin when `isInIframe === true`. |
| Regression suite (`tests/phase04.test.ts` & full suite) | Pass | `179/179` automated tests passed. |

## Manual Verification Required (External Boundary)

Interactive Google account selection and consent cannot be executed inside this headless container sandbox. To complete live end-to-end verification:

1. Ensure Supabase Auth **Redirect URLs** include:
   - `https://ais-dev-jg34i4hblweaantlhonsyo-148240019079.asia-southeast1.run.app/auth/callback`
   - `https://ais-pre-jg34i4hblweaantlhonsyo-148240019079.asia-southeast1.run.app/auth/callback`
2. Open the standalone Development App URL directly in a browser tab (not inside the AI Studio preview iframe).
3. Click **Sign in → Continue with Google**, select a Google account, and confirm:
   - Redirect completes cleanly to `/` without `?code=` or `?auth_error=`.
   - Top-right Google avatar, display name, and verified email appear.
   - Reloading preserves the authenticated session.
   - Logging out clears session and conversation state.
