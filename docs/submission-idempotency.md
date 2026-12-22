# Submission Idempotency

## Design Goal

Prevent duplicate CDS submissions under double-clicks, mobile network retries, browser refreshes, or delayed gateway responses while strictly rejecting conflicting reuse of an idempotency key.

## Scope & Key Binding

Idempotency is evaluated by `evaluateSubmissionIdempotency` (`server/submission/submission-idempotency.ts`) against the composite tuple:

`(ownerUserId, applicationId, idempotencyKey)` → stored `IdempotencyEntry { snapshotHash, submissionId, createdAt }`.

## Decision Matrix

| Condition | Result | HTTP / Error Code |
| --- | --- | --- |
| No prior entry for key | `action: 'proceed'` — executes full atomic commit. | `200` on commit |
| Prior entry matches `ownerUserId`, `applicationId`, and `snapshotHash` | `action: 'replay'` — returns original committed `SubmissionReceipt` with `idempotentReplay: true` and appends `submission_duplicate_recovered` audit event. | `200` |
| Prior entry exists with different `ownerUserId`, `applicationId`, or `snapshotHash` | `action: 'conflict'` — rejected without mutating state. | `409 IDEMPOTENCY_CONFLICT` |
| Different idempotency key for an already-submitted application | Rejected by existing submission check inside application lock. | `409 DUPLICATE_SUBMISSION` |

## Consent Idempotency

Consent preparation and confirmation (`server/consent/consent-repository.ts`) also track owner-scoped idempotency keys so retried checkbox confirmation requests do not duplicate acceptance history rows.

## Ordering Guarantee

Idempotency lookup runs **before** acquiring the duplicate-submission rejection path inside `executeAtomicSubmissionTransaction`, ensuring safe network replays always restore the original receipt rather than returning a confusing `DUPLICATE_SUBMISSION` error.

## Database Constraint Plan

The review-only migration `supabase/migrations/0013_submission_consent_handover_review.sql` declares both `UNIQUE (application_id)` and `UNIQUE (owner_user_id, application_id, idempotency_key)` on `public.submission_snapshots` to enforce these guarantees at the database level once deployed.
