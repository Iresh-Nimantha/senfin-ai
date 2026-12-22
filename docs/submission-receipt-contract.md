# Submission Receipt Contract

## Overview

`buildSubmissionReceiptFromRecord` (`server/submission/submission-receipt-service.ts`) constructs the applicant-facing `SubmissionReceipt` exclusively from a committed `SubmissionRecord`. No receipt may be fabricated prior to commit or after a rolled-back transaction.

## Structure (`SubmissionReceipt`)

- `submissionId`: UUID of the committed submission record.
- `submissionReference`: CSPRNG internal reference (`SEN-CDS-2026-XXXXXXXX`).
- `applicationId`: Parent application UUID.
- `submittedAt`: ISO-8601 server commit timestamp.
- `submissionStatus`: `'submitted' | 'under_review' | 'approved' | 'rejected' | 'withdrawn'`.
- `applicantDisplayName`: Display name from authenticated caller context.
- `brokerDisplayName`: `'Senfin Securities Limited'`.
- `assignedAdviserName`: Existing assigned adviser display name or `null` (never invented).
- `reviewQueue`: `'assigned_adviser' | 'unassigned_review_queue'`.
- `externalCdsStatus`: `'not_submitted_external_api_unavailable'`.
- `externalCdsAccountOpened`: `false` (strict literal type).
- `nextSteps`: Localized (`en`, `si`, `ta`) post-submission guidance.
- `permittedActions`: Currently permitted applicant actions after submission.
- `acknowledgmentNotice`: Localized internal handover disclosure.

## Data Minimization

Receipts omit raw NIC numbers, full bank account numbers, TINs, internal outbox errors, and document storage paths.

## Delivery & Download Channels

- **API**: `GET /api/applications/:id/submission/receipt` (returns `404` when no committed submission exists; `Cache-Control: private, no-store, max-age=0`).
- **UI**: `src/components/submission/SubmissionSuccessCard.tsx` (allowlisted generative UI component) and `FinalReviewDialog.tsx` receipt view.
- **Downloadable Copy**: Client-side Blob `.txt` acknowledgment download generated in `src/lib/submission/client-submission.ts` without using `window.open` or `window.alert`.
