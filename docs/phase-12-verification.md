# Phase 12 Verification

All checks ran after the final code edit on `2026-12-22`.

## Automated & Build Checks
- `npm test`: **103/103 passed** (exit 0), including all 13 Phase 12 blocks and updated Phase 03/06/11 assertions.
- `compile_applet`: **Build succeeded**.
- `lint_applet` (`tsc --noEmit`): **0 errors**.
- `bun audit`: **0 vulnerabilities** (490 packages checked).

## Live HTTP Probes (`http://localhost:3000`)
- `GET /api/health` → `200` (`phase: "phase-12"`).
- `GET /api/system/status` → `200` (`phase: "phase-12"`, `reconciliationRulesVersion: "2026.12.1"`, `tools: 71`, `migrationDraftsCount: 11`).
- `GET /api/reference/banks` → `200` (`approvalStatus: "pending_approved_seed"`, `banks: []`).
- `GET /api/reference/banks/sample-id/branches` → `200` (`approvalStatus: "pending_approved_seed"`, `branches: []`).
- `GET /api/reference/banks/bad!id/branches` → `400`.
- `GET /api/applications/not-a-uuid/reconciliation` → `400`.
- Unauthenticated `GET` to `/reconciliation`, `/suggested-defaults`, `/field-conflicts`, `/field-provenance`, `/collection-plan` → `401`.
- Unauthenticated `POST` to `/reconcile`, `/confirm-defaults`, `/resolve-conflict` → `401`.
- Untrusted `Origin` `POST` to `/reconcile` → `403`.

## Browser Verification (Playwright Chromium)
- Desktop (`1440×900`): `.playwright-cli/p12-r2-desktop-defaults.png` — clean single-box `Smart defaults & reconciliation` dialog, side-by-side `Smart defaults` & `Evidence policy` buttons, honest bank registry pending notice.
- Mobile (`390×844`): `.playwright-cli/p12-r2-mobile-defaults.png` — `scrollWidth: 390 / innerWidth: 390` (zero horizontal overflow).
- Console: **0 errors, 0 warnings**.

## External Blockers (Honest Status)
- Direct Supabase database/RLS connection is unavailable in this container; SQL migration drafts `0001`–`0011` remain unapplied review-only drafts.
- Official approved Sri Lankan bank & branch reference directory has not yet been imported (0 fabricated codes ship in code).
- Official CDS TIN mandatory/format validation rules remain flagged `pending_rule_approval`.
