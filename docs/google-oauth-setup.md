# Google OAuth Setup Guide

## Required URLs in Supabase Auth

Register the **active** applet URLs in Supabase (**Authentication → URL Configuration**):

- **Site URL**:
  `https://ais-dev-bt4xdvyhemrvr4s76wxhul-242962170155.asia-southeast1.run.app`
- **Redirect URLs** (add **both**):
  - `https://ais-dev-bt4xdvyhemrvr4s76wxhul-242962170155.asia-southeast1.run.app/auth/callback`
  - `https://ais-pre-bt4xdvyhemrvr4s76wxhul-242962170155.asia-southeast1.run.app/auth/callback`

*(Remove stale URLs belonging to older/copied applet IDs such as `cm27l4pq67g56xgk46sao7-271845668940`.)*

## Required Environment Variables (`Settings > Secrets`)

- `NEXT_PUBLIC_SUPABASE_URL` — `https://iuaezgsihmpenjtswzwa.supabase.co`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Your Supabase publishable/anon key (browser-safe; RLS remains enforced)
- **Leave `NEXT_PUBLIC_APP_URL` unset** (or remove it if it points to an older applet URL). AI Studio automatically injects the active `APP_URL` at runtime, and the server prioritizes `APP_URL` over `NEXT_PUBLIC_APP_URL`.

## Authentication Architecture
- **Standard full-page PKCE redirection** (server-managed HttpOnly session cookies via `@supabase/ssr`).
- Zero popup windows, zero `window.closed` polling, and zero cross-window `postMessage` auth handlers.
- Inside an embedded AI Studio preview iframe, the sign-in dialog displays **Open in Browser** so PKCE starts and completes in the exact same standalone browser tab.
- Express handles `GET /auth/callback` directly with single-use authorization code deduplication, session verification (`getUser()`), best-effort profile loading, and a `303` redirect back to `/` (or `/?auth_error=...` on failure).

## Troubleshooting
1. **Google sign-in inside preview iframe**: Click **Open in Browser** inside the sign-in dialog first, then sign in with Google in that standalone tab.
2. **Stale applet URL**: Keep `NEXT_PUBLIC_APP_URL` unset in AI Studio secrets so the server uses the active runtime `APP_URL`.
3. **Google provider check**: Confirm Google is enabled in **Supabase Dashboard → Authentication → Providers → Google**, and verify `GET /api/auth/url` returns a valid Google authorization URL.
