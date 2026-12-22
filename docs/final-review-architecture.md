# Final Review Architecture

## Overview

Phase 15 introduces the authoritative final application review, digital consent, atomic submission, submission receipt, and internal broker handover layer for the **Senfin AI CDS Onboarding Assistant** (`SUBMISSION_ENGINE_VERSION = '2026.15.1'`, `CONSENT_REGISTRY_VERSION = '2026.15.1-consent'`).

It preserves the existing runtime architecture (Vite + React 19 + Express + TypeScript) and reuses prior phase services rather than creating a parallel backend.

## Layered Flow

1. **Summary & Context Projection** (`server/submission/application-summary-service.ts`): Combines authenticated applicant context, Phase 14 validation results, active supporting documents (excluding superseded versions), category confirmations, broker routing summary, and consent requirements.
2. **Readiness Gate** (`server/submission/submission-readiness-service.ts`): Evaluates a fresh validation run and consent status to produce one deterministic `SubmissionReadinessState`.
3. **Final Review Edits** (`server/submission/final-review-service.ts`): Applies category edits with revision matching and post-submission locks, triggering incremental revalidation and targeted invalidation of bound confirmations, snapshot-bound consents, and pending submission preparations.
4. **Explicit Digital Consent** (`server/consent/`): Versioned legal agreement registry, separate prepare/confirm workflow, SHA-256 content hashes, and history-preserving invalidation.
5. **Prepared Submission Action** (`server/submission/submission-preparation.ts`): Short-lived (10-minute TTL) server preparation bound to owner, application ID, revision, snapshot hash, rules version, consent versions, active document versions, and idempotency key.
6. **Atomic Commit Transaction** (`server/submission/submission-transaction.ts`): Acquires per-application submission lock, re-verifies every prerequisite, enforces idempotency, creates immutable snapshot + unique internal reference + handover outbox event + sanitized audit events, and rolls back cleanly on any failure.
7. **Receipt & Recovery** (`server/submission/submission-receipt-service.ts`, `server/submission/submission-recovery.ts`): Restores committed receipts strictly from persisted submission records after interruptions without creating duplicates.

## API Surface (`server/routes/phase15-routes.ts`)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/applications/:id/summary` | Masked final application summary (`private, no-store`). |
| `GET /api/applications/:id/final-review` | Summary, snapshot hash, readiness evaluation, and recovery state. |
| `GET /api/applications/:id/consents` | Applicable consent requirements and current acceptance status. |
| `POST /api/applications/:id/consents/prepare` | Prepares a version- and snapshot-bound consent action. |
| `POST /api/applications/:id/consents/confirm` | Records explicit applicant consent acceptance. |
| `POST /api/applications/:id/submission/prepare` | Creates a 10-minute bound submission preparation token. |
| `POST /api/applications/:id/submit` | Executes atomic commit (fail-closed when `ENABLE_LIVE_ONBOARDING=false`). |
| `GET /api/applications/:id/submission` | Returns committed status, outbox delivery status, and recovery state. |
| `GET /api/applications/:id/submission/receipt` | Returns the authoritative `SubmissionReceipt` if committed. |
| `GET /api/applications/:id/status` | Returns DB status mapped to 5-stage UI stage and localized label. |

Existing Phase 14 route `GET /api/applications/:id/readiness` is reused unchanged.

## UI Surface

- `src/components/submission/FinalReviewDialog.tsx` — Expandable category review with masked summary display and full-string editing (preserving leading zeros), active documents list, un-prechecked versioned agreements, `PEP = Yes` review alert, explicit final acknowledgment checkbox, `"Submit application to Senfin"`, receipt view, post-submission lock, and `en`/`si`/`ta` language switcher.
- `src/components/submission/SubmissionSuccessCard.tsx` — Allowlisted generative UI receipt card (`41` total registry components/fixtures).
- Entry point placed in the footer of `src/components/validation/ReadinessDialog.tsx` (`"Final review & submit"`) to keep the mobile `TopBar` (`390px`) uncluttered.
- `src/lib/submission/client-submission.ts` — Client-side preview Web Crypto SHA-256 snapshot hashing and Blob `.txt` acknowledgment download (no `window.open`).

## Production Boundaries & Open Blockers

- `ENABLE_LIVE_ONBOARDING` defaults to `false`; live submission returns `403 LIVE_SUBMISSION_GATE_CLOSED`.
- Direct inspection and execution against the live Supabase PostgreSQL instance is unavailable in this sandbox; `supabase/migrations/0013_submission_consent_handover_review.sql` is a review-only draft.
- Official Senfin/CSE CDS legal agreements are flagged `pending_approval` and no external CSE CDS API is connected (`externalCdsApiConnected: false`).
