# Conditional Question Engine

Implemented in `server/questionnaire/conditional-visibility-engine.ts` (server authoritative) and mirrored identically in `src/lib/questionnaire/client-schema.ts` (immediate UI visibility).

## Allowlisted Operators
- `always`, `never`
- `equals`, `not_equals`
- `in`, `not_in`
- `exists`, `missing`
- `greater_than`, `less_than`
- `all`, `any` (recursive boolean combinators)
- `pending_rule_approval` (always returns `requires_review`)

## Safety & Unknown Semantics
- Zero `eval`, dynamic `Function`, arbitrary JavaScript expressions, or model-generated SQL.
- When a referenced prerequisite field is unanswered/missing, `equals`, `not_equals`, `in`, `not_in`, `greater_than`, and `less_than` return `'unknown'` — never `'false'`.
- In `questionnaire-progress.ts`, `'unknown'` increments `unresolvedConditionalCount` and prevents premature completion.
- In `DynamicFormRenderer.tsx`, conditional follow-ups remain hidden until their condition evaluates `'true'`, keeping the form uncluttered while progress accounting tracks unresolved prerequisites honestly.

## Active Conditional Flows
- `correspondence_same_as_residential = 'different'` → reveals `correspondence_address_line1`, `correspondence_city`.
- `employment_status = 'employed'` → reveals `employer_name`, `occupation`.
- `employment_status = 'self_employed'` → reveals `business_name`, `occupation`.
- `bank_name` present → reveals `bank_branch`.
- `tax_residency_outside_sl = 'yes'` → reveals `foreign_tax_jurisdiction`.
- `pep_declaration = 'yes'` → reveals `pep_details`.
