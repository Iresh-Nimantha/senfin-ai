# Post-Submission Data Protection

## Edit Lock Enforcement

Implemented in `server/submission/submission-authorization.ts`:

- `isApplicationEditableByApplicant` returns `false` whenever either `hasCommittedSubmission === true` or `applicationStatus` is outside `APPLICANT_EDITABLE_STATUSES`.
- `authorizeApplicantMutation` blocks cross-user edits with `FORBIDDEN` and blocks post-submission edits with `APPLICATION_LOCKED_POST_SUBMISSION`.
- `handleFinalReviewCategoryEdit` (`server/submission/final-review-service.ts`) checks this guard before accepting any category edit; post-submission edits return `APPLICATION_LOCKED_POST_SUBMISSION` (verified in `tests/phase15.test.ts` and browser UI check `postSubmissionLocked: true`).

## Immutable Records

Once committed:
- The `ApplicationSubmissionSnapshot` and its SHA-256 `snapshotHash` are never overwritten or mutated in place.
- Active consent acceptances linked to the submission retain their exact `textVersion`, `contentHash`, `language`, and `applicationSnapshotHash`.
- Any subsequent applicant clarification or withdrawal must occur through an authorized staff/correction workflow rather than direct mutation of the submitted packet.

## Read Access & Caching

- Every Phase 15 read endpoint verifies authentication via `requireAuthenticatedCaller` and ownership via `verifyApplicationOwnership`.
- All responses set `Cache-Control: private, no-store, max-age=0`.
- Supporting documents expose `accessMode: 'private_short_lived'` and never public unauthenticated URLs.

## Database Hardening Plan (Pending Live Audit)

In `supabase/migrations/0013_submission_consent_handover_review.sql` (not yet executed):
- Enable RLS on `public.submission_snapshots` and `public.submission_handover_outbox`.
- `REVOKE UPDATE, DELETE ON public.submission_snapshots FROM authenticated, anon;`
- `REVOKE ALL ON public.submission_handover_outbox FROM anon;`
- Audit existing DB helper `public.is_submitted_document` and RLS policies against live schema before enabling live onboarding.
