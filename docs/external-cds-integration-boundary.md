# External CDS Integration Boundary

## Current Integration Status

**No external Colombo Stock Exchange (CSE) Central Depository Systems (CDS) API is connected.**

Across the entire Phase 15 stack, this boundary is enforced via typed constants and explicit disclosures:

- `/api/health` returns `externalCdsApiConnected: false`.
- `ApplicationSummary` and `SubmissionReadinessResult` enforce literal `externalCdsApiConnected: false`.
- `SubmissionRecord` and `GET /api/applications/:id/status` set `externalCdsStatus: 'not_submitted_external_api_unavailable'`.
- `SubmissionReceipt` enforces literal `externalCdsAccountOpened: false` and `externalCdsStatus: 'not_submitted_external_api_unavailable'`.
- `FinalReviewDialog.tsx`, `SubmissionSuccessCard.tsx`, and the `cds_application_declaration` consent preview explicitly inform applicants that submission places their application into the **internal Senfin broker review queue** and does **not** confirm that an external CDS account has been opened.

## Strict Prohibitions

- Never fabricate a CSE CDS account number, broker trading ID, or external clearing acknowledgment.
- Never claim instant regulatory approval or automatic account activation upon clicking `"Submit application to Senfin"`.
- Never treat an internal `SEN-CDS-2026-XXXXXXXX` reference as an external depository reference.

## Future Integration Contract

When an authorized CSE CDS gateway is provisioned in a future phase:
1. Consume committed `public.submission_snapshots` exclusively via a post-approval broker staff action (never directly from applicant submit).
2. Add a separate external submission state machine and webhook reconciliation table without mutating the original immutable applicant snapshot.
3. Keep external API credentials strictly server-side.
