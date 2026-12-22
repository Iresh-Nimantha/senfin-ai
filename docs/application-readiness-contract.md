# Application Readiness Contract

Implemented in `server/validation/readiness-service.ts`.

## Readiness States
- `incomplete`: Required fields or category confirmations are still missing, with no active hard conflicts or staff-review escalations.
- `processing`: Background document extraction jobs are still `queued` or `processing`.
- `blocked`: One or more active authoritative rules failed with blocking severity (conflict, invalid format, unverified OTP, unreadable document, prohibited default, invalidated snapshot).
- `requires_review`: At least one item requires Senfin compliance/staff review (e.g., `pep_declaration = yes`, unresolved bank/account-holder review).
- `ready_for_final_review`: Zero blocking errors, zero pending processing jobs, zero staff-review escalations, validation service available, and all required category snapshots confirmed and valid.
- `unavailable`: Validation service could not evaluate rules or no run exists yet. Never treated as ready.

## Database Status Mapping
`mapReadinessToDbStatus()` maps readiness strictly onto existing `onboarding_applications` statuses without inventing unapproved enum values:
- Already-terminal or post-submission states (`submitted`, `under_review`, `approved`, `rejected`, `withdrawn`) are never regressed.
- `ready_for_final_review` → `status: 'ready_for_review'`, `stage: 'review'`.
- All other states → `status: 'in_progress'`, `stage: 'complete'`.

## Phase 15 Gate Flags
Every readiness response explicitly sets:
- `finalSubmissionEnabled: false`
- `externalCdsSubmissionClaimed: false`
- `autoConsentAccepted: false`
