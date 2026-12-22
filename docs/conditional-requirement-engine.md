# Conditional Requirement Engine

Implemented in `server/workflow/condition-evaluator.ts`.

- Uses a strict allowlisted AST (`always`, `never`, `pending_rule_approval`, `answer_equals`, `answer_in`, `answer_not_empty`, `document_present`, `document_quality_issue`, `has_field_conflict`, `has_broker_request`, `extraction_failed`, `not`, `all`, `any`).
- Zero `eval`, dynamic JS, SQL strings, or model-generated expressions.
- Explicit outputs: `required`, `optional`, `not_applicable`, `unknown`, `requires_review`.
- Unknown or pending-approval rules are never silently coerced to completed requirements.
