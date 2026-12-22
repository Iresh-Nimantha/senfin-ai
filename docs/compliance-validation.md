# Compliance Validation

Implemented in `server/validation/compliance-validator.ts` and `server/validation/tax-validator.ts`.

## Core Regulatory Safeguards
- **No Pre-Selected Defaults**: PEP (`pep_declaration`), FATCA (`fatca_declaration`), and CRS (`crs_declaration`) declarations **never** default to `'no'`, `'yes'`, or any inferred value. Unanswered items block confirmation.
- **No OCR / AI Auto-Fill**: `validateComplianceNoDefaultPolicy()` rejects any compliance declaration whose `origin` is `ocr_candidate`, `vision_candidate`, `structured_ai_candidate`, or `deterministic_derivation` (`COMPLIANCE_DEFAULT_PROHIBITED`, blocking).
- **PEP Staff Review Escalation**: Answering `'yes'` to PEP triggers `requires_staff_review` and prevents self-service bypass to `ready_for_final_review`.
- **Legal Text Approval Gate**: `validateComplianceLegalTextStatus()` keeps final regulatory attestation copy explicitly marked `pending_approval` (non-blocking warning/pending until approved legal wording is supplied by Senfin compliance).

## Tax / TIN Integrity
- **Never Derive TIN from NIC**: `validateTinNoNicInference()` blocks any `tin_number` whose `origin === 'deterministic_derivation'` (`TIN_INFERRED_FROM_DERIVATION_BLOCKED`) or that clones `nic_number` from a non-applicant/non-document origin.
- **Official IRD Rules Pending**: `validateTinPendingOfficialRule()` explicitly reports official IRD TIN applicability and regex formatting as `pending_approval` rather than inventing unverified validation patterns.
