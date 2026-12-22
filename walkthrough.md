# Security Summary

**Date:** 2026-12-22  
**Open Vulnerabilities:** `0` (`bun audit` checked `457` packages — no vulnerabilities found)

## Verified Safeguards

| Area | Safeguard |
|---|---|
| Authentication & OAuth | Standalone top-level PKCE redirect flow with `HttpOnly; SameSite=Lax` verifier cookies, `Cache-Control: no-store`, and server-verified caller sessions. Embedded previews display **"Open in Browser to Sign In"** rather than popups or cross-window token transfers. |
| Verified Email Trust | `emailVerified` is derived strictly from server-confirmed timestamps (`email_confirmed_at` / `confirmed_at`), never editable user metadata, before allowing reuse in CDS registration forms. |
| Route Authorization | Unauthenticated requests are rejected (`GET /api/profile` → `401`, `GET /api/conversations` → `401`, `POST /api/onboarding/submit` → `403`). |
| Diagnostics Protection | `/api/dev/auth-diagnostics` exposes only non-sensitive booleans and `appOrigin`, and returns HTTP `404` when `NODE_ENV=production`. |
| UI Hygiene | Internal database/security jargon was removed from user-facing dialogs, and developer-only gallery/readiness controls are gated behind `import.meta.env.DEV`. |
| Live Onboarding Gating | Live submissions and document uploads remain safely disabled (`liveOnboardingEnabled: false`, `documentUploadsEnabled: false`) until external database migrations, SMS OTP, and compliance gates are complete. |

## Issues Resolved

- **Email confirmation trust boundary:** Ensured questionnaire and validation routes pass server-verified `emailVerified` rather than treating any present email string as confirmed.
- **Diagnostics hardening:** Added safe `appOrigin`, `embeddedPreviewDetected`, and `callbackRouteAvailable` fields while preserving production `404` gating and zero secret/token exposure.
- **User-facing copy cleanup:** Removed internal implementation references from `AttachmentSecurityDialog` and gated dev-only tabs/buttons in `SettingsDialog`.

See `docs/production-readiness-report.md` and `docs/remaining-blockers.md` for external launch gates (manual standalone Google OAuth sign-in, live Supabase migration execution, SMS OTP provider, and compliance approvals).
