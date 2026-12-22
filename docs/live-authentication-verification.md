# Live Authentication & Mobile OTP Verification (Phase 18.3)

**Date:** 2026-12-22

## Verified Live Inside Sandbox

- **3-message guest chat limit (server-side enforcement via `http://localhost:3000/api/chat`):**
  - Message 1 (SSE): `HTTP 200` (`accepted: 1, remaining: 2`, `TTFT: 1063 ms`)
  - Message 2: `HTTP 200` (`accepted: 2, remaining: 1`)
  - Message 3: `HTTP 200` (`accepted: 3, remaining: 0`)
  - Message 4: **`HTTP 429 GUEST_LIMIT_REACHED`** (`accepted: 3, remaining: 0`)
- **Rollback safety:** Verified during earlier upstream `RATE_LIMIT` responses that failed turns roll back the guest slot (`acceptedCount` does not advance).
- **Protected endpoint boundaries:** Unauthenticated calls return `401` (`corrections`, `notifications`, `memory`) and `403` (`resubmit`).
- **UUID continuity design check (`server/auth/phone-verification-service.ts`):** Verified lines 394 & 512–521 enforce UUID continuity and idempotently synchronize `profiles.phone_e164` & `phone_verified_at` strictly server-side from `authUser.phone_confirmed_at` (never trusting client timestamps).
- **OAuth-safe headers:** `Cross-Origin-Opener-Policy: same-origin-allow-popups` verified live.

## External Blockers (Not Runnable in Sandbox)

- **Live Google OAuth round-trip:** Interactive Google login, callback, session refresh, avatar fetch, guest-to-auth conversation merge, logout, and account switching require an authorized interactive Google account and live Supabase Auth redirect URL configuration.
- **Live SMS OTP delivery:** Sri Lankan mobile normalization, unit validation, cooldowns, and rate limits pass in `tests/phase05.test.ts`, but live OTP SMS sending/verification/expiry/duplicate-phone checks require a configured SMS provider (e.g., Twilio/MessageBird via Supabase Auth) and an authorized test mobile number. No fake OTPs were introduced.
