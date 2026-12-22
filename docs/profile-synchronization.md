# Profile Synchronization & Verified Email Integration

## Authoritative Schema Alignment

Live inspection confirmed `public.profiles` contains **only**:

- `id` (`UUID`, matches `auth.users.id`)
- `full_name` (`TEXT`)
- `phone_e164` (`TEXT`)
- `phone_verified_at` (`TIMESTAMPTZ`)
- `preferred_language` (`TEXT`)
- `created_at` (`TIMESTAMPTZ`)
- `updated_at` (`TIMESTAMPTZ`)

There are **no** `email`, `avatar_url`, or `oauth_display_name` columns in `public.profiles`. `server/auth/profile-service.ts` strictly selects `AUTHORITATIVE_PROFILES_SELECT` so nonexistent columns are never queried.

## Combined Typed Identity (`ApplicantProfile`)

`mapProfileFromSources()` in `src/lib/auth/types.ts` merges:

| Field | Authoritative Source | Trust / Usage Rule |
|---|---|---|
| `userId` | `auth.users.id` | Primary ownership key for all API queries and caches. |
| `email` | `auth.users.email` | Verified identity source (never editable via `PATCH /api/profile`). |
| `emailVerified` | `auth.users.email_confirmed_at` / `confirmed_at` | Computed server-side only; ignores client-editable `user_metadata.email_verified`. |
| `avatarUrl` | `user_metadata.avatar_url` / `picture` / Google identity data | Sanitized via `sanitizeAvatarUrl()` (HTTPS only); initials fallback on load failure. |
| `displayName` | `public.profiles.full_name` → Google display metadata | Friendly greeting only; **never** used as legal KYC name or authorization basis. |
| `legalName` | `application_details.answers.confirmed_legal_name` | Set strictly via KYC confirmation flow. |
| `phoneNumber` / `phoneVerified` | `public.profiles.phone_e164` & `phone_verified_at` | Verified strictly via phone OTP workflow (never forced immediately after Google sign-in). |

## Verified Email Reuse in CDS Registration

- `requireAuthenticatedCaller()` (`server/auth/session.ts`) computes `emailVerified` strictly from authoritative Supabase Auth confirmation timestamps.
- `server/routes/phase13-routes.ts` and `server/routes/phase15-routes.ts` forward `emailVerified` through `server/questionnaire/questionnaire-service.ts` and `server/validation/validation-service.ts`.
- `server/questionnaire/questionnaire-generator.ts` marks `email_address` sourced from `authenticated_account` as `isConfirmed: true` when `authenticatedEmailVerified === true`, preventing redundant re-entry while keeping unverified emails unconfirmed.

## Graceful Recovery

If `public.profiles` SELECT/upsert/backfill fails, `loadOrInitializeApplicantProfile()` logs only the sanitized error code, returns `profileSyncStatus: 'fallback'`, preserves the authenticated Supabase session, and exposes **Retry profile sync** inside `ProfileMenu` and `SettingsDialog`.
