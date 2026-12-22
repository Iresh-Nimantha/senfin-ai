# Submission Reference Policy

## Format & Generation

Implemented in `server/submission/submission-reference-service.ts`:

- **Prefix**: `SUBMISSION_REFERENCE_PREFIX = 'SEN-CDS-2026'`
- **Random Suffix**: 8 characters drawn from the human-safe uppercase alphabet `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (excludes visually ambiguous `0`, `O`, `1`, `I`).
- **Entropy Source**: `crypto.randomBytes(8)` (CSPRNG) to prevent sequential enumeration or guessing.
- **Format Validator**: `isValidSubmissionReferenceFormat(ref)` enforces `/^SEN-CDS-\d{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/`.
- **Collision Check**: `generateSubmissionReference` retries up to 25 attempts against the set of existing references before throwing.

## Strict Meaning Boundaries

1. **Internal Tracking Only**: The reference identifies a committed internal submission packet handed to the Senfin review workflow.
2. **Not an Authorization Credential**: Possession of a submission reference never grants read or write access to an application; all routes verify authenticated ownership (`requireAuthenticatedCaller` + ownership checks).
3. **Not an External CDS Account Number**: A `SEN-CDS-2026-XXXXXXXX` reference must never be presented as an official CSE Central Depository Systems account number.

## Database Enforcement Plan

`supabase/migrations/0013_submission_consent_handover_review.sql` declares `submission_reference text NOT NULL UNIQUE` on `public.submission_snapshots` alongside an internal `submission_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE` used for ordering/auditing without exposing predictable counts to applicants.
