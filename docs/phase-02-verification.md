# Phase 02 Verification Report

> **Important honesty notice:** Direct Supabase/PostgreSQL credentials are not available in this sandbox container. All checks below are **local unit, policy-invariant, build, and browser verification tests** — **not** live production database tests.

## Live Database Checks Pending External Execution

Run after executing `supabase/inspection/00_readonly_audit.sql` and applying reviewed migrations on an isolated staging database:
- Guest blocked from private tables (`profiles`, `onboarding_applications`, `senfin_documents`, `senfin_conversations`, `senfin_memory_items`)
- Applicant A blocked from Applicant B records and private storage paths
- Applicant blocked from modifying `admin_*` tables, broker decisions, or submitted applications
- `TRUNCATE` denied for `anon` and `authenticated`
- Unpublished knowledge chunks excluded by `match_published_knowledge`
- Confirmed `senfin_extracted_fields` trigger rejects silent overwrite
- Existing Senfin CDS Admin Dashboard flows verified end-to-end

## Local Phase 02 Checks Executed

- Strict TypeScript (`npm run typecheck`) — verified after final edits
- Production build (`npm run build` — client `dist/` + server `server.js`) — verified after final edits
- Pure domain & security invariant tests (`tests/core.test.ts` + `tests/phase02.test.ts`):
  - Identity separation (`oauth_display_name`, `confirmed_legal_name`, `entered_phone_number`, `verified_phone_number`, `identity_verification_status`)
  - Client verification flag & staff role stripping
  - Conversational memory blocking NIC, bank numbers, OTPs, and base64 images
  - Hybrid extraction conflict preservation, idempotency keys, and confirmed-field lock
  - Storage magic-byte signature validation (`PDF`/`JPEG`/`PNG`) and cross-user path denial
  - All 5 stage labels (`Verify`, `Upload`, `Analyze`, `Complete`, `Review and submit`) mapped strictly to `verify`, `complete`, `review`
  - All 8 authoritative statuses respecting applicant edit locks on submitted states
  - Registration field registry covering all 11 categories with EN/SI/TA labels and zero auto-confirmation
  - Ownership check throwing `403` when Applicant B attempts to access Applicant A's resource
- Browser verification via `playwright-cli` confirming official uploaded Senfin logo renders crisply in both light and dark modes with zero console errors.

## Gate Decision

Keep `ENABLE_LIVE_ONBOARDING=false` and `ENABLE_DOCUMENT_UPLOADS=false`. Do **not** proceed to Phase 03 until live staging verification signs off on `00_readonly_audit.sql` and the reviewed security remediation migrations.
