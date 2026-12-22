# Question Selection Engine

Implemented in `server/questionnaire/question-selection-engine.ts` and orchestrated by `server/questionnaire/questionnaire-generator.ts`.

## Evaluation Inputs
For each field template in `QUESTIONNAIRE_FIELD_TEMPLATES`, selection evaluates:
- Condition visibility outcome (`true`, `false`, `unknown`, `requires_review`)
- Phase 12 reconciled field state (`applicant_confirmed`, `conflict`, `invalid`, `missing`, etc.)
- Smart default availability (excluding prohibited compliance/financial/tax/consent fields)
- Draft entry presence
- Broker correction requests
- Missing supporting document flags

## Selection Reasons
- `already_confirmed` — skipped from active collection when `includeConfirmed` is false.
- `broker_correction_requested` — prioritized for applicant revision.
- `conflicting_evidence` — blocked until applicant/staff resolves conflict.
- `invalid_value` — surfaced with validation errors.
- `document_required` — flags supporting document replacement.
- `suggested_awaiting_confirmation` — displays provenance label and requires explicit applicant confirmation.
- `missing_required` — must be answered explicitly.
- `conditional_follow_up` — active because parent condition evaluated `true`.
- `unknown_applicability` — prerequisite unanswered; **never treated as optional or complete**.
- `staff_review_required` — pending official rule approval (`tin_number`, `income_range`).
- `not_applicable` — excluded from active collection and completion denominator.
- `optional_unanswered` — optional field without blocking impact.
