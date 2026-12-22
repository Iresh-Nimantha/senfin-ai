# Submission Recovery

## Purpose

When a client encounters a timeout, browser reload, tab close, or dropped HTTP response around final submission, `resolveSubmissionRecoveryState` (`server/submission/submission-recovery.ts`) provides a deterministic, side-effect-free answer on whether the application was committed.

## Returned State (`SubmissionRecoveryState`)

- `status`: `'committed' | 'not_submitted'`
- `receipt`: Authoritative `SubmissionReceipt | null` (built exclusively from the persisted `SubmissionRecord`).
- `handoverStatus`: Latest outbox event `deliveryStatus` (`pending | delivered | failed_retrying | dead_letter | none`).
- `canSafelyRetrySubmit`: `false` when `status === 'committed'`; `true` when `status === 'not_submitted'`.
- `recoveryGuidance`: Localized (`en`, `si`, `ta`) applicant instructions.

## Integration Points

- `GET /api/applications/:id/final-review` includes `recovery` so opening the final review modal after a reload immediately restores a committed receipt instead of showing an editable form.
- `GET /api/applications/:id/submission` includes `recovery` alongside `submitted`, `submissionReference`, `submissionStatus`, and `handoverDeliveryStatus`.

## Guarantees

1. **No Duplicate Submissions**: Recovery queries never insert new submissions or mutate application status.
2. **Rollback Safety**: If a transaction rolled back (`TRANSACTION_ROLLED_BACK`), `status` reports `not_submitted` and `canSafelyRetrySubmit` is `true` with zero orphaned outbox rows.
3. **Outbox Decoupling**: A temporary broker handover delivery failure (`failed_retrying`) after commit still reports `status: 'committed'` and preserves the applicant's receipt. Downstream retries advance asynchronously without rolling back the submission.
