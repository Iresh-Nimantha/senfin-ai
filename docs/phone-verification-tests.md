# Phone Verification Test Plan & Coverage

## Automated Unit Tests (`tests/phase05.test.ts`)
1. **Sri Lankan Normalization**: Verifies `0771234567`, `771234567`, `+94771234567`, `0094771234567`, `077-123 4567`, and `(077) 123-4567` all normalize to `+94771234567` with country `LK` and masked form `+94 77 ••• ••67`.
2. **Invalid Rejection**: Rejects blank (`EMPTY_PHONE`), malformed (`INVALID_FORMAT`), fixed-line (`0112345678` → `NOT_MOBILE`), and unsupported foreign numbers (`+14155552671` → `UNSUPPORTED_COUNTRY`).
3. **Masking Safety**: Confirms `maskPhoneNumber` hides middle digits and handles `null`/short values safely.
4. **State Machine & Levels 0–5**: Verifies all 12 explicit states exist and `deriveVerificationLevel` maps guest, Google-only, verified mobile, validated docs, confirmed application, and broker-verified states accurately.
5. **Protected-Action Guard Matrix**: Tests all 9 actions across guest (`401`), Level 1 unverified (`403 PHONE_VERIFICATION_REQUIRED`), wrong owner (`403 APPLICATION_OWNERSHIP_REQUIRED`), submitted immutability (`409 APPLICATION_LOCKED`, while `communicate_with_staff` stays allowed), and independent security gates (`SECURITY_GATE_ACTIVE`, `UPLOAD_SECURITY_GATE_ACTIVE`).
6. **Status Payload Privacy**: Verifies `buildVerificationStatusForUser` masks numbers, never leaks raw E.164 values, and keeps `humanAssistedVerificationEnabled: false`.
7. **Contextual Suggestions**: Verifies Level 1 Google-only users receive a mobile verification prompt without upload/start actions, while Level 2 verified users advance to onboarding suggestions.
8. **Localization Parity**: Confirms `en`, `si`, and `ta` `phoneVerification` dictionaries contain identical non-empty keys.

## Live HTTP & Browser Checks
- Unauthenticated `GET /api/auth/verification-status` returns Level 0 guest status with `humanAssistedVerificationEnabled: false`.
- Mutating routes (`/send`, `/resend`, `/change`, `/verify`) reject missing/untrusted `Origin` with `403`, invalid payloads with `400`, and unauthenticated callers with `401`.
- `POST /api/documents/upload` rejects unauthenticated callers with `401`.
- Playwright verifies clean Settings → Profile rendering (no fake OTP inputs for guests), Sinhala & Tamil zero overflow at `390px`, `UI gallery (21)` rendering, and zero console/page errors.

## Manual Tests Requiring Live Credentials
- Real Google sign-in + real Sri Lankan SIM SMS delivery via Supabase Phone provider.
- Incorrect OTP, expired OTP, resend cooldown, and number conflict responses from live Supabase Auth.
- Confirming `auth.users.id` UUID stays identical before and after phone verification and `profiles.phone_e164`/`phone_verified_at` update properly.
