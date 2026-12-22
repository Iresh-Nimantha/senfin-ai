# Questionnaire Admin Integration

Compatibility contracts are maintained so the external Senfin Admin Dashboard can consume questionnaire outputs without a competing answer store.

## Authoritative Data Model Compatibility
- Standard non-compliance answers map to existing `application_details` updates via `save_application_details(p_application_id, p_answers_patch, p_expected_revision)`.
- Compliance declarations map to `compliance_answers` keyed by `(application_id, question_key, question_version)` so legal text versions remain auditable.
- Category confirmations and invalidations align with Phase 09/12 `CATEGORY_LABELS` and `category_confirmations`.
- Broker correction requests feed directly into `generateAdaptiveQuestionnaire({ brokerCorrectionFieldKeys })`, prioritizing requested fields with `selectionReason: 'broker_correction_requested'`.

## Audit & Review Compatibility
- Questionnaire mutations emit sanitized audit metadata (field counts, action IDs, rules version, persistence mode) compatible with `senfin_audit_events`. Raw NIC, TIN, and bank account values are excluded.
- Fields awaiting official rule approval (`tin_number`, `income_range`) and draft compliance wording (`2026.13.1-pending-legal-signoff`) surface `requires_review` / `approvalNotice` metadata so staff reviewers can see unresolved regulatory items explicitly.
- Final regulatory submission remains disabled (`finalSubmissionEnabled: false`) until Phase 15 approval.
