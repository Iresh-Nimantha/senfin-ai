# Sensitive Answer Confirmation Policy

## Protected Field Classes
- **Restricted identity**: `full_legal_name`, `nic_number`, `date_of_birth`, `tin_number`, `tax_residency_outside_sl`, `foreign_tax_jurisdiction`, `pep_declaration`, `pep_details`.
- **Restricted financial**: `bank_name`, `bank_branch`, `account_holder_name`, `dividend_bank_account`, `source_of_funds`, `income_range`.
- **Compliance & consent**: `tax_residency_outside_sl`, `pep_declaration`, `pep_details`, `cds_terms_consent` (`legalTextLocked: true`, isolated individually).

## Mandatory Safeguards
1. **No Auto-Defaults / No Auto-Confirm**: Extracted, derived, suggested, and conversationally parsed values never become confirmed without an explicit user action.
2. **No Pre-Selected Legal Answers**: Radio declarations (`pep_declaration`, `tax_residency_outside_sl`) and consent checkboxes (`cds_terms_consent`) always start unselected/unchecked.
3. **No Chat-Triggered Legal Consent**: Short replies (`"Yes"`, `"OK"`, `"Same"`, `"ඔව්"`, `"ஆம்"`) and LLM extraction outputs are blocked from populating or confirming compliance/consent fields.
4. **Explicit Sensitive Gate**: `confirmAndPersistPreparedAnswers` rejects confirmation with `SENSITIVE_CONFIRMATION_REQUIRED` when `confirmSensitiveFields === false` and any update touches sensitive or compliance fields.
5. **No Raw Sensitive Leakage**: Server audit events, error notices, and Groq extraction prompts omit raw NIC numbers, TINs, and bank account numbers (masking via `safeMaskForField`).
6. **Verified Account Protection**: Google profile display names never overwrite confirmed legal names; verified mobile numbers require SMS OTP re-verification outside the questionnaire.
