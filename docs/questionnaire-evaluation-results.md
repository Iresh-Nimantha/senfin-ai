# Questionnaire Evaluation Results (Phase 13)

## Evaluation Scope & Honesty Statement
All automated checks below were executed against **synthetic local test fixtures and preview-mode UI flows** inside this sandbox. No live applicant data, production Supabase database records, or live Groq LLM accuracy benchmarks were measured (because direct DB credentials and live production traffic are unavailable here).

## Automated Unit & Integration Tests (`npm test`)
- **Result**: `115/115` tests passed (`0` failed, `0` skipped), including all **12 new Phase 13 test suites** in `tests/phase13.test.ts`:
  - Allowlisted condition evaluation & `unknown` propagation
  - Dependency graph acyclicity + synthetic cycle detection
  - `bank_name` → `bank_branch` and `correspondence_same_as_residential = 'same'` invalidation
  - Leading-zero string preservation (`00123456`, `091234567V`, `00700`)
  - Honest pending-approval status for `tin_number` and `income_range`
  - Unselected/unchecked compliance & consent declarations + `EXPLICIT_CHOICE_REQUIRED`
  - Confirmed-field skipping & complete `en`/`si`/`ta` template coverage
  - Ambiguous reply blocking (`"Yes"`, `"The same one"`, `"I work privately"`, `"ඔව්"`, `"ஆம்"`) + unallowed/compliance injection rejection
  - Draft ownership, stale revision rejection, OTP field guard, and draft branch clearing
  - Prepare-and-confirm sensitive confirmation gate, idempotent replay, and cascading branch invalidation
  - Authoritative completion progress excluding non-applicable and unconfirmed suggestions
  - Registration of all 14 new Phase 13 native agent tools (`85` total unique tools across catalog)
  - All `33` Generative UI allowlist component fixtures pass strict Zod validation

## Headless Browser Verification (`playwright-cli`)
- **Round 1 Desktop (`1440x900`) & Mobile (`390x844`)**: Identified 3 real issues — conditional follow-ups rendered while `'unknown'`, tall suggestion box left empty column beside `NIC number`, and validation error banner used a green checkmark icon.
- **Round 2 Desktop (`1440x900`) & Mobile (`390x844`) after fixes**:
  - Conditional follow-ups hidden initially (`corrHiddenInitially`, `empFollowUpHiddenInitially`, `bankBranchHiddenInitially`, `pepDetailsHiddenInitially`, `foreignTaxHiddenInitially` all `true`) and revealed dynamically on selection.
  - Bank change cleared `bank_branch` from `"Colombo Main"` to `""` with visible invalidation notice.
  - Sinhala (`සිං`) and Tamil (`தமிழ்`) switching translated headings while preserving `"00123456"`.
  - Ambiguous `"Yes"` blocked; multi-field message proposed unconfirmed candidates cleanly.
  - Validation warning banner rendered amber warning surface + triangle icon.
  - Mobile horizontal overflow: `scrollWidth === 390 === innerWidth` (`overflowX: false`).
  - Browser console errors: `0`.

## Not Yet Measured (External Dependencies)
- Live Groq JSON extraction precision/recall (requires `GROQ_API_KEY` + labeled evaluation corpus).
- Live Supabase RPC latency, RLS denial tests, and multi-user concurrency under PostgreSQL.
- Legal/compliance team sign-off on official Sinhala/Tamil/English PEP, FATCA, and CRS wording.
