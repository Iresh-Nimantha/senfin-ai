# Phase 17 — Verification Report: Broker Corrections, Targeted Editing & Secure Resubmission

## Summary of Implementation

Implemented the complete Phase 17 modular correction, targeted application editing, replacement document versioning, before-and-after diffing, incremental validation, selective category reconfirmation, consent re-evaluation, atomic resubmission, submission version history, and session recovery architecture.

## Key Modules Added

- **Review-Only Supabase Migration Draft**: `supabase/migrations/0015_corrections_resubmission_review.sql` (not executed against live Supabase; requires DBA, security, and Admin Dashboard reconciliation).
- **Server Correction Engine (`server/corrections/`)**:
  - `types.ts`, `schemas.ts`, `correction-lifecycle.ts`, `correction-scope-policy.ts`, `correction-authorization.ts`, `correction-dependency-resolver.ts`
  - `correction-repository.ts`, `correction-event-service.ts`, `correction-working-revision.ts`, `correction-request-service.ts`, `correction-item-service.ts`, `correction-field-service.ts`
  - `correction-document-service.ts`, `correction-clarification-service.ts`, `correction-diff-service.ts`, `correction-confirmation-service.ts`, `correction-validation-service.ts`, `correction-readiness-service.ts`
  - `correction-resubmission-service.ts`, `correction-recovery.ts`, `correction-service.ts`
- **HTTP API (`server/routes/phase17-routes.ts`)**: Mounted under `/api/applications/:id/corrections/*`, `/resubmission/prepare`, `/resubmit`, and `/submissions/history`.
- **Notifications**: Extended `server/notifications/types.ts` and `server/notifications/notification-event-registry.ts` with `correction.updated`, `correction.cancelled`, `correction.document_processed`, `correction.additional_information_required`, `correction.resolved`, and `correction.reopened`.
- **Native Agent Tools**: Added 22 Phase 17 tools to `server/agent/tools/definitions.ts`.
- **Typed Generative UI & Multilingual Dialog**:
  - `src/lib/corrections/client-corrections.ts` (EN/SI/TA translations + masking + clearly labeled synthetic preview fixture)
  - `src/components/corrections/CorrectionCards.tsx` (14 typed correction cards)
  - `src/components/corrections/CorrectionsDialog.tsx` (accessible multi-tab correction workflow)
  - Registered in `src/lib/generative-ui/schemas.ts`, `src/components/generative-ui/registry.tsx`, `src/components/chat/TopBar.tsx`, and `src/App.tsx`.

## Security Safeguards Enforced

- Only active AAL2 staff with `corrections.manage` and matching broker/branch/assignment scope can create or resolve formal correction requests.
- Server-enforced `CorrectionScopePolicy` rejects unauthorized field edits and document replacements regardless of client UI state.
- Original submitted snapshots and original documents/checksums remain immutable; working revisions isolate proposed changes.
- Stale extraction results from superseded document versions are logged and ignored without overwriting active evidence.
- Explicit applicant confirmation required for field edits, clarifications, category reconfirmations, consent renewals, and resubmission.
- Atomic resubmission transaction supports rollback safety, idempotency replay protection, concurrent staff-change rejection, and broker assignment continuity.
- Live production resubmission remains gated behind `ENABLE_LIVE_ONBOARDING="true"`.

## External Blockers & Pending Live Verification

1. **Live Supabase Schema Audit**: `supabase/migrations/0015_corrections_resubmission_review.sql` is review-only and has not been applied to `https://iuaezgsihmpenjtswzwa.supabase.co`.
2. **Authoritative RPC & RLS Reconciliation**: Verify live `save_application_details`, `submit_reviewed_application`, `check_submission_confirmations`, `protect_broker_status`, `record_broker_decision`, and `broker_*` functions before enabling live writes.
3. **Legal Approval & External CDS API**: Formal consent wording sign-off and external CSE CDS API integration remain unavailable in this environment.
4. **Runtime Framework Note**: Sandbox runs Vite + React 19 + Express (not Next.js App Router).

## Readiness for Phase 18

Phase 17 establishes the typed architecture, security boundaries, unit tests, and UI flows needed to proceed into **Phase 18 — Security Hardening, Performance Optimization, Comprehensive End-to-End Testing and Production Readiness**.
