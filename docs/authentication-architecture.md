# Authentication Architecture — Senfin AI

## Overview

Senfin AI uses a single authoritative **server-managed Supabase PKCE OAuth** architecture backed by first-party `HttpOnly` session cookies (`SameSite=Lax`, `Secure` on HTTPS, plain-HTTP allowed strictly for local `localhost` development). There is no competing browser-side auth client, no popup window polling (`window.closed`), no cross-window `postMessage` token transfer, and no client-accessible token storage (`localStorage` / `sessionStorage`).

## Components

| Layer | File | Responsibility |
|---|---|---|
| React context | `src/contexts/AuthContext.tsx` | Single authoritative `AuthProvider` shared across the entire app. |
| Session hook | `src/hooks/useAuthSession.ts` | Explicit lifecycle (`initializing`, `authenticated`, `guest`, `recoverable_error`), embedded iframe detection, monotonic epoch guards, single redirect-error consumption, guest claim trigger, logout state reset. |
| OAuth start routes | `server/routes/phase04-routes.ts` | `GET /api/auth/url` and `POST /api/auth/google` (CSRF origin-checked) initiating Supabase Google PKCE with `skipBrowserRedirect: true` and `prompt: select_account`. |
| OAuth callback | `server/routes/phase04-routes.ts` | `GET /auth/callback` (and `/auth/callback/`, plus `/?code=...` safety forward in `server.ts`), single-use SHA-256 code-exchange deduplication cache, server-side `getUser()` verification before redirecting to sanitized `safeNext`. |
| Session validation | `server/auth/session.ts` | `requireAuthenticatedCaller()` and `getOptionalAuthenticatedUser()` verify JWTs via `supabase.auth.getUser()` and compute authoritative `emailVerified` strictly from `email_confirmed_at` / `confirmed_at`. |
| Cookie helpers | `server/auth/cookies.ts` | `HttpOnly; SameSite=Lax` cookie serialization with `Secure` over HTTPS / TLS proxy and duplicate `Set-Cookie` replacement (`setOrReplaceSetCookie`). |
| Origin validation | `server/auth/redirect.ts` | Trusted origin allowlist derived dynamically from `APP_URL` (plus matching `ais-dev-`/`ais-pre-` sibling and dev `localhost`), open-redirect protection via `validateSafeRedirectPath()`, and CSRF mutation origin checks. |
| Dev diagnostics | `server/routes/phase04-routes.ts` | `GET /api/dev/auth-diagnostics` returns strictly booleans and trusted origin (returns `404` when `NODE_ENV=production`). |

## Environment Support

1. **Google AI Studio Embedded Preview**: `useAuthSession` detects `window.self !== window.top` and disables in-frame PKCE initiation. `AuthDialog` renders a clear **"Open in Browser to Sign In"** link targeting the trusted application origin (never the `aistudio.google.com` editor URL).
2. **Local Development**: Uses plain HTTP `localhost:<port>` with non-`Secure` `HttpOnly; SameSite=Lax` cookies, live Supabase Auth, and live Groq integration.
3. **Standalone Deployed Application**: HTTPS-only `Secure; HttpOnly; SameSite=Lax` cookies, `Strict-Transport-Security`, CSP (`frame-ancestors`, tight `img-src`), `Cache-Control: no-store` on auth endpoints, and verified redirect destinations.

## Lifecycle & Safety Guarantees

- **No guest flash**: `AuthLifecycleState` starts in `initializing` until `/api/auth/session` resolves.
- **No duplicate exchange**: Single-use authorization codes are deduplicated via an in-memory SHA-256 keyed TTL map (`2 min`) across concurrent prefetches or refreshes.
- **Account switching isolation**: `hydratedUserIdRef` and `authEpochRef` discard stale in-flight responses and purge React Query caches on logout or UUID change.
- **Recovery without forced logout**: Profile DB failures preserve the verified Supabase Auth session and surface a **Retry profile sync** action.
