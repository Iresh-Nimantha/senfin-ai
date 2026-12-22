# Validation Evaluation Results

> **Transparency Notice**: All automated metrics below come from deterministic synthetic unit tests (`node:test`) and headless Chromium verification in this sandbox. Live Supabase PostgreSQL records, real OCR pipelines, and production Sri Lankan regulatory datasets were **not** available and are **not** claimed as tested.

## Automated Unit Test Suite (`npm test`)
- **Total Tests**: **127 / 127 passing** (`0` failed, `0` skipped), including **12 new Phase 14 tests** in `tests/phase14.test.ts`:
  1. Validation rule registry has zero circular dependencies and enforces lifecycle transitions.
  2. Pending/draft rules never silently act as production blockers.
  3. Field validators preserve leading zeros (`"00123456"`), reject scientific notation (`"1.23E+7"`), and reject unverified phone OTP.
  4. Cross-field rules catch NIC/DOB mismatch warning, missing employer, and PEP staff review escalation.
  5. TIN is never inferred from NIC and compliance cannot be auto-filled from OCR/AI.
  6. Validation unavailability returns `unavailable` rather than falsely passed.
  7. Deduplication removes duplicate root causes and sanitizer strips raw sensitive numbers.
  8. Incremental validation targets only rules impacted by changed field.
  9. Canonical SHA-256 snapshot excludes volatile timestamps and unrelated categories.
  10. Prepare-and-confirm enforces explicit confirmation, idempotency, tampering rejection, cross-user denial, revision-only preservation, and targeted invalidation.
  11. Readiness reaches `ready_for_final_review` only when all checks pass and never auto-submits or auto-consents.
  12. All 15 Phase 14 native agent tools are registered in `AGENT_TOOL_CATALOG` (**97 unique tools total**).

## Browser Verification (`playwright-cli`, Chromium)
- Desktop `1440×900` and mobile `390×844` verified against `http://localhost:3000`.
- Mobile horizontal overflow: **0 px** (`scrollWidth: 390`, `innerWidth: 390`, `dialogScrollWidth: 356`, `dialogClientWidth: 356`).
- Console errors / warnings: **0 / 0**.
- Verified interactively: preview banner visible, bank account `"00123456"` preserved, PEP unselected blocks with disabled checkbox, all 5 checkboxes start unchecked, confirming `Personal identity` + `Contact information` yields `2/5`, editing NIC invalidates **only** `Personal identity` (`1/5`, `Contact information` intact), selecting `PEP = Yes` triggers `Manual compliance review required` (`Staff review: 1`), and `en` / `si` / `ta` headings translate cleanly.

## External Evaluation Blockers
- Real Sri Lankan bank/branch reference seed CSV/JSON pending approval.
- Official IRD TIN rules and income band definitions pending approval.
- Final legal wording for PEP/FATCA/CRS declarations pending compliance sign-off.
- Live Supabase DB schema audit of legacy validation tables and RPCs pending production credentials.
