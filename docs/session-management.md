# Session Management

## Cookie Security Policy

- Server-managed session cookies use `@supabase/ssr` with `flowType: 'pkce'`.
- In HTTPS cross-origin preview iframes (`X-Forwarded-Proto: https` or `https://` `APP_URL`), cookies emit: `HttpOnly; Secure; SameSite=None` (without `Partitioned` so popup and iframe share the same cookie jar).
- On plain-HTTP `localhost` development testing, cookies emit `HttpOnly; SameSite=Lax`.
- `app.set('trust proxy', 1)` is configured in `server.ts` so TLS termination behind the reverse proxy is honored.

## Server-Side Verification

- Every protected endpoint calls `requireAuthenticatedCaller(supabase)` which executes `supabase.auth.getUser()`.
- Client-supplied user IDs or unverified JWT payloads are never trusted as authorization proof.
- Cookie-authenticated mutations (`POST /api/auth/logout`, `POST /api/auth/google`, `POST /api/guest/claim`, `PATCH /api/profile`) enforce strict `Origin` header validation matching `APP_URL`.

## Logout & Account Switching

`POST /api/auth/logout` terminates the Supabase session, clears all `sb-*` cookies, clears React Query cached private data (`queryClient.removeQueries()`), clears local UI draft/onboarding state, and returns the UI cleanly to guest mode without deleting persisted server conversations or applications.
