# Verification Security Policy

## Identity Continuity & Anti-Duplication
- Always attach/change a mobile number for a signed-in Google user via `supabase.auth.updateUser({ phone })` and `supabase.auth.verifyOtp({ phone, token, type: 'phone_change' })`.
- Never call `signInWithOtp()` for authenticated mobile linking, as it risks creating duplicate accounts.
- After OTP confirmation, the server re-fetches `supabase.auth.getUser()` and asserts strict `verifiedUser.id === authUser.id`. Any mismatch halts verification with HTTP `409` and writes a sanitized audit event.

## CSRF, Validation & Client Untrustworthiness
- All mutating phone routes (`POST /api/auth/phone/send`, `/resend`, `/change`, `/verify`) enforce exact `Origin` validation via `isTrustedMutationOrigin` (returns `403` when missing or untrusted).
- Request bodies are validated strictly with Zod (`sendPhoneSchema`, `verifyPhoneSchema`).
- Frontend verification badges, `localStorage`, and client-supplied timestamps are never trusted. `PATCH /api/profile` rejects `phone_verified_at` and other privileged fields.

## Rate Limiting, Lockout & Concurrency
- **Resend cooldown**: default `60s` per user per destination phone.
- **Hourly send caps**: `5` per user, `4` per SHA-256-hashed phone number, `12` per client IP.
- **Brute-force protection**: max `5` failed OTP checks per active code window and `10` verify requests per 10 minutes per user.
- **Concurrent verification mutex**: `inFlightVerify` flag rejects parallel verify attempts for the same user with HTTP `409`.

## Secret & PII Protection
- OTP codes are never logged, persisted to `localStorage`/`sessionStorage`, stored in `assistant_messages`, or echoed in API responses.
- React component state clears OTP digits immediately after successful verification or when switching numbers.
- Audit records (`senfin_audit_events`) store only `actor_id`, `event_type`, `masked_phone`, `reason_code`, and `method`.
- Number conflicts (`number_conflict`, HTTP `409`) return non-enumerating guidance instructing the applicant to contact Senfin support rather than exposing another account's email or details.
