# Broker Handover Architecture

## Purpose

Moves a committed CDS onboarding application into Senfin Securities Limited's internal broker review workflow reliably without fabricating staff assignments or claiming external CSE CDS account activation.

## Conservative Routing (`server/submission/broker-handover-service.ts`)

`resolveBrokerHandoverSummary({ existingAssignment, staffReviewFlags })`:

- Always sets `brokerDisplayName: 'Senfin Securities Limited'`.
- **When an existing valid adviser assignment exists**: preserves `companyCode`, `branchId`, `branchDisplayName`, `adviserId`, and `assignedAdviserName`, setting `reviewQueue: 'assigned_adviser'` and `assignmentStatus: 'assigned'`.
- **When unassigned**: does **not** invent a staff member; sets `adviserId: null`, `assignedAdviserName: null`, `reviewQueue: 'unassigned_review_queue'`, and `assignmentStatus: 'pending_staff_assignment'`.
- Deduplicates and sorts `staffReviewFlags` (for example, when `PEP = Yes` triggers mandatory compliance review).

## Transactional Outbox (`server/submission/submission-event-service.ts`)

Every committed submission atomically writes a `HandoverOutboxEvent` alongside the `SubmissionRecord`:

- `eventType`: `'broker.handover.requested'`
- `eventVersion`: `'1.0.0'`
- `submissionId`, `submissionReference`, `applicationId`, `ownerUserId`
- `reviewQueue`, `staffReviewFlags`
- `deliveryStatus`: `'pending' | 'delivered' | 'failed_retrying' | 'dead_letter'`
- `attempts`, `maxAttempts` (`5`), `lastErrorSanitized`

## Failure Isolation & Retry Progression

`advanceOutboxDelivery` manages safe post-commit retries:
- Failed delivery attempts increment `attempts`, attach a sanitized error code (no raw secrets or PII), and move to `failed_retrying` (or `dead_letter` once `attempts >= maxAttempts`).
- Successful retry transitions to `delivered` and clears `lastErrorSanitized`.
- Delivered events are idempotent no-ops on repeat calls.
- Downstream delivery failures **never** roll back the applicant's committed submission or revoke their receipt.
