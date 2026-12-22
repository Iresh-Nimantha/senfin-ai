# Submission Evaluation Results

## Test Scope & Honesty Boundary

All automated and browser checks executed for Phase 15 ran against **deterministic synthetic test contexts** in the local sandbox (`ENABLE_LIVE_ONBOARDING=false`). Live Supabase PostgreSQL writes, real broker staff handovers, and external CSE CDS submissions were **not** executed.

## Automated Unit & Integration Suite (`npm test`)

- **Total Result**: **133 / 133 passed** (`0` failed, `0` skipped).
- **Regression Updates**:
  - `tests/phase03.test.ts` updated for `41` allowlisted generative UI components and fixtures (`SubmissionSuccessCard` added).
  - `tests/phase06.test.ts`, `tests/phase11.test.ts`, `tests/phase12.test.ts` updated for `108` unique native agent tools.
- **New Phase 15 Suite (`tests/phase15.test.ts` — 6 test groups)**:
  1. **Summary Filtering & Model Masking**: Confirms replaced document `doc-old` is excluded (`totalActive === 3`), `externalCdsApiConnected === false`, and `projectSummaryForModel` omits raw NIC (`199412345678`) and bank account (`00123456`).
  2. **Consent Policy Safeguards**: Confirms live mode flags pending legal agreements (`hasPendingLegalApprovals === true`, `allMandatorySatisfied === false`), optional marketing stays separate/satisfied, `explicitConfirmation: false` returns `EXPLICIT_CONFIRMATION_REQUIRED`, and mandatory decline returns `MANDATORY_DECLINE_FORBIDDEN`.
  3. **Targeted Consent Invalidation**: Editing invalidates snapshot-bound mandatory consents (`information_accuracy_declaration`) while preserving `optional_market_updates` as `active` and keeping full consent history.
  4. **Atomic Submission Lifecycle**: Verifies `ready_for_consent → ready_for_submission`, rejects cross-user (`FORBIDDEN`), rejects expired preparation (`PREPARATION_EXPIRED`), verifies rollback cleans outbox (`TRANSACTION_ROLLED_BACK`, 0 outbox rows), commits atomically with valid `SEN-CDS-2026-XXXXXXXX` ref and `externalCdsAccountOpened: false`, replays identical idempotency key (`idempotentReplay: true`), rejects conflicting key reuse (`IDEMPOTENCY_CONFLICT`), blocks post-submission edit (`APPLICATION_LOCKED_POST_SUBMISSION`), restores receipt via recovery (`canSafelyRetrySubmit: false`), and advances outbox retry (`failed_retrying → delivered`).
  5. **Status Transitions & Reference Uniqueness**: Allows `ready_for_review → submitted` (applicant) and `submitted → under_review` (staff); blocks applicant self-approval (`ready_for_review → approved`, `submitted → approved`); generates 20 unique CSPRNG references matching the strict format regex.
  6. **Native Agent Tool Registration**: Confirms all 15 Phase 15 tools exist inside `AGENT_TOOL_CATALOG` (`108` unique total).

## Build & Type Check

- `compile_applet`: Build succeeded.
- `lint_applet` (`tsc --noEmit`): 0 errors.

## Headless Browser Verification (`playwright-cli`)

Tested desktop (`1440×900`) and mobile (`390×844`):
- Console errors: `0` | Console warnings: `0`.
- `allStartUnchecked: true`, `submitDisabledInitially: true`.
- `bankMaskedSummary: "••••3456"`, `bankEditValue: "00123456"` (leading zeros preserved).
- After editing bank account: `accuracyAfterEdit: false` (targeted invalidation), `optionalAfterEdit: true` (marketing preserved).
- `pepNoticeVisible: true`, `submitEnabledWhenReady: true`.
- Committed receipt: `receiptHasRef: true`, `receiptMentionsExternalBoundary: true`, `postSubmissionLocked: true`.
- Mobile layout overflow check: `scrollWidth: 390`, `innerWidth: 390`, `dialogScrollWidth: 356`, `dialogClientWidth: 356` (zero horizontal overflow).
- Tamil heading check: `taHeading: "இறுதி மதிப்பாய்வு, சம்மதம் மற்றும் சமர்ப்பிப்பு"`.
- Visual screenshots captured and inspected: `.playwright-cli/p15-desktop-review.png`, `.playwright-cli/p15-desktop-receipt.png`, `.playwright-cli/p15-mobile-receipt.png`.
