# Questionnaire Draft Management

Implemented in `server/questionnaire/draft-service.ts`.

## Storage Policy
- **Zero Sensitive KYC in `localStorage`**: Questionnaire answers, NIC numbers, TINs, bank account numbers, and compliance choices are never stored in browser `localStorage`.
- Server-side draft storage is keyed by `applicationId` and strictly bound to `ownerUserId`. Cross-user reads or writes return `'forbidden'`.
- Unauthenticated preview mode stores temporary walkthrough state only in React component memory and clears on reload.

## Concurrency & Field Protections
- Every draft save checks `expectedRevision === currentRevision`, returning `REVISION_CONFLICT` on stale updates.
- Unknown fields and OTP-gated / locked fields (such as `verified_phone_number`) are rejected and reported in `rejectedKeys`.
- Updating `bank_name` in a draft automatically deletes any stale draft `bank_branch` and reports it in `invalidatedKeys`.
- Draft saves **never** mark values or compliance declarations as confirmed.
- Confirmed fields are removed from the draft entry map via `clearConfirmedDraftKeys`.

## External Persistence Blocker
While `ENABLE_LIVE_ONBOARDING` remains `"false"` and Supabase migrations/audits are unapplied, drafts reside in the owner-scoped process-local sidecar. Production persistence across restarts requires completing the Supabase schema audit and approved migration rollout.
