# Authentication & Profile Schema

Authority: **Supabase Auth** (`auth.users`). Do **not** modify Supabase-managed `auth.*` tables directly.

## Supported Flows

1. **Google OAuth** via Supabase Auth SSR session cookies (validated server-side with `auth.getUser()`).
2. **Phone OTP verification** via Supabase Auth Phone provider.
3. **Phone ownership linked to authenticated Google account** (`phone_verification_method = 'linked_google_phone_otp'`).
4. **Optional phone-only authentication** with verified linking checks preventing duplicate applicant accounts.
5. **Profile initialization & restoration** tied strictly to `profiles.id = auth.users.id`.

## Strictly Separated Identity Concepts

| Field in `public.profiles` | Purpose | Client Editable? |
| --- | --- | --- |
| `oauth_display_name` | Google display name from OAuth metadata | No (OAuth sync) |
| `confirmed_legal_name` | Legal name verified against NIC/Passport | **No** (server/staff protected) |
| `email` | Authenticated email from `auth.users` | No |
| `entered_phone_number` | User-entered contact number | Yes (unverified) |
| `verified_phone_number` | OTP-verified ownership number | **No** (server protected) |
| `phone_verification_method` | `supabase_phone_otp` / `linked_google_phone_otp` / `staff_manual_check` | **No** |
| `phone_verified_at` | Timestamp of verified ownership | **No** |
| `identity_verification_status` | `unverified` / `phone_verified` / `pending_review` / `verified` / `rejected` | **No** |

Client-supplied verification flags and staff role fields are stripped in `src/lib/auth/identity.ts` and blocked by the database trigger in `0003_auth_profile_compatibility.sql`.
