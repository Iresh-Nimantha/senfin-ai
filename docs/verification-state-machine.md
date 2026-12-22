# Verification State Machine & Conceptual Levels

## 12 Explicit Application States
Defined in `src/lib/phone/state-machine.ts` (`PHONE_VERIFICATION_STATES`). These states drive UI rendering and API responses without writing unsupported enum values to existing database status columns.

| State | Meaning |
| --- | --- |
| `unverified` | No verified mobile number linked yet |
| `requesting_code` | Server is calling `supabase.auth.updateUser({ phone })` |
| `code_sent` | Real SMS OTP request succeeded; awaiting user entry |
| `verifying` | Server is calling `supabase.auth.verifyOtp({ type: 'phone_change' })` |
| `verified` | Supabase Auth confirmed phone & UUID continuity verified |
| `invalid_code` | OTP rejected as incorrect (attempt counter incremented) |
| `expired_code` | No active pending code or provider returned expired |
| `rate_limited` | Cooldown, send quota, or brute-force attempt limit hit |
| `delivery_failed` | SMS provider missing (`503`), unreachable, or gateway error (`502`) |
| `number_conflict` | Phone already associated with another account (`409`) |
| `session_expired` | Caller authentication expired (`401`) |
| `verification_failed` | Unexpected verification failure or UUID mismatch |

## Conceptual Verification Levels (0–5)
- **Level 0 (`GUEST`)**: Unauthenticated visitor; public Q&A only.
- **Level 1 (`AUTHENTICATED_GOOGLE`)**: Google sign-in completed; can manage profile and conversations, blocked from onboarding.
- **Level 2 (`VERIFIED_MOBILE`)**: Authenticated Google user with verified Sri Lankan mobile number via SMS OTP.
- **Level 3 (`DOCUMENTS_VALIDATED`)**: Required KYC documents validated (future phase).
- **Level 4 (`APPLICANT_CONFIRMED`)**: Applicant explicitly confirmed extracted fields (future phase).
- **Level 5 (`BROKER_IDENTITY_VERIFIED`)**: Authorized Senfin staff/broker identity verification (future phase).

Neither Google authentication nor SMS OTP proves legal identity or CDS account approval.

## Disabled Human-Assisted Contract
`HumanAssistedVerificationContract` defines a disabled (`enabled: false`) placeholder for future broker-approved staff-assisted WhatsApp verification. It never bypasses SMS OTP automatically.
