# Applicant Profile Contract

## Logical Model (`src/lib/auth/types.ts`)

`ApplicantProfile` maps safely onto existing Supabase Auth metadata, `profiles`, `onboarding_applications`, and `application_details` without adding duplicate columns or triggers:

- `userId` ← `auth.users.id`
- `displayName` ← `profiles.full_name` or Google metadata fallback (`null` if missing)
- `legalName` ← `application_details.answers.confirmed_legal_name` (`null` until KYC confirmed — **never** populated from Google display name)
- `email` ← `auth.users.email`
- `avatarUrl` ← sanitized HTTPS `user_metadata.avatar_url` / `picture` (`null` if missing or invalid)
- `phoneNumber` ← `profiles.phone_e164`
- `phoneVerified` ← strictly `Boolean(profiles.phone_verified_at)`
- `phoneVerifiedAt` ← `profiles.phone_verified_at`
- `preferredLanguage` ← `profiles.preferred_language` (`en` | `si` | `ta`)
- `appearancePreference` ← `user_metadata.appearance_preference` (`light` | `dark` | `system`)
- `authenticationProvider` ← `app_metadata.provider`
- `applicationStatus` / `currentApplicationId` ← authoritative `onboarding_applications` row selected by `pickActiveApplication`
- `createdAt` / `updatedAt` ← `profiles` timestamps

## Editable Allowlist (`PATCH /api/profile`)

Strict Zod schema (`.strict()`) permits **only**:
- `displayName`
- `preferredLanguage`
- `appearancePreference`
- `notificationEnabled`

Any request containing `phone_verified_at`, `legalName`, `email`, `role`, `status`, or unknown fields fails closed with HTTP `400`.
