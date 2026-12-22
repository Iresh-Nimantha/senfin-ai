# Phone Verification Architecture (Phase 05)

## Core Objective
Verify the Sri Lankan mobile number of an existing Google-authenticated applicant without creating a duplicate Supabase account. The same `auth.users.id` UUID remains authoritative across Google sign-in, SMS OTP verification, `profiles`, conversations, CDS applications, documents, extracted fields, memory, and broker staff communication.

## Runtime Note
This workspace runs **Vite 8 + React 19 + Express 4 (`server.ts`) + Tailwind CSS v4** rather than Next.js App Router. All API routes live in Express (`server/routes/phase05-routes.ts`) and preserve strict server-side cookie/session security (`HttpOnly`, `SameSite=None; Secure` on HTTPS preview iframes, `SameSite=Lax` on local HTTP).

## Flow Summary
1. Applicant signs in via Google OAuth (Phase 04), establishing Level 1 (`AUTHENTICATED_GOOGLE`) with an authoritative `auth.users.id`.
2. Client opens **Settings → Profile → Verify mobile number** (`PhoneVerificationPanel.tsx`).
3. Client normalizes locally for UX feedback (`src/lib/phone/normalization.ts`) and posts E.164 input to `POST /api/auth/phone/send` (or `/resend`, `/change`).
4. Express validates CSRF `Origin`, Zod schema, and authenticated Supabase session (`requireAuthenticatedCaller`).
5. `requestPhoneVerificationOtp` (`server/auth/phone-verification-service.ts`) enforces per-user, hashed-phone, and per-IP rate limits, then invokes `client.auth.updateUser({ phone })` — **never** `signInWithOtp()`.
6. Supabase Auth dispatches a real SMS OTP via the configured SMS gateway. No simulated codes or fallback delivery exist.
7. Applicant enters the numeric OTP into the accessible multi-digit input (`autoComplete="one-time-code"`, paste spread, keyboard navigation) and submits `POST /api/auth/phone/verify`.
8. `verifyPhoneVerificationOtp` enforces concurrent-verify mutex + brute-force lockout, calls `client.auth.verifyOtp({ phone, token, type: 'phone_change' })`, re-fetches `client.auth.getUser()`, verifies strict `auth.users.id` UUID continuity, and idempotently synchronizes `profiles.phone_e164` and `profiles.phone_verified_at`.
9. Client clears OTP digits from React state and refreshes `/api/auth/session` + `/api/assistant/context`, advancing the applicant to Level 2 (`VERIFIED_MOBILE`).

## Database Reuse
- Reuses `auth.users` / `auth.identities` (managed by Supabase Auth).
- Reuses `profiles.phone_e164` and `profiles.phone_verified_at` (never trusting client timestamps or flags).
- Records sanitized events in `senfin_audit_events` (masked phone and reason code only; never OTPs or full phone numbers).
- No duplicate accounts, triggers, or phone-verification tables are created.
- Human-assisted WhatsApp verification exists only as a strictly disabled boundary contract (`humanAssistedVerificationEnabled: false`).
