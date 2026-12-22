# Validation Rule Registry

## Purpose
`server/validation/validation-rule-registry.ts` defines every deterministic onboarding rule declaratively with explicit authority, lifecycle status, scope, dependencies, localized titles, and recommended action types.

## Rule Metadata
Each `ValidationRuleDefinition` specifies:
- `ruleId` (stable identifier, e.g. `VAL_BANK_ACCOUNT_IDENTIFIER`, `VAL_COMPLIANCE_PEP_DETAILS`)
- `ruleVersion`
- `scope` (`field`, `cross_field`, `cross_document`, `document`, `conditional`, `compliance`, `tax`, `confirmation`, `readiness`)
- `categoryKey`
- `authority` (`approved_regulatory`, `approved_broker`, `technical`, `proposed`, `pending_approval`)
- `lifecycleStatus` (`draft`, `reviewed`, `approved`, `active`, `superseded`, `archived`)
- `defaultSeverity`
- `executorMethod` (allowlisted enum)
- `dependsOnFields`, `dependsOnRules`, `requiredDocumentTypes`, `targetFieldKeys`
- `blocksCategoryConfirmation` / `blocksFinalReadiness`

## Rule Coverage
- **Personal & Identity**: Full legal name, NIC string format, DOB ISO format, NIC/DOB year consistency.
- **Contact**: Email format, OTP-verified mobile phone enforcement.
- **Address**: Residential address required fields, correspondence address conditional validation.
- **Bank & Dividend**: Identifier string validation (preserves leading zeros, blocks scientific notation), bank reference check (reports `pending` when official directory is empty), bank-branch pairing membership check.
- **Employment & Financial**: Conditional employer name when employed, source of funds.
- **Tax / TIN**: Anti-NIC-inference enforcement, official IRD rule status (`pending_approval`, non-blocking).
- **Compliance**: Explicit PEP/FATCA/CRS selection, prohibition of OCR/AI defaults, PEP staff review escalation, legal text status (`pending_approval`).
- **Documents & Cross-Document**: Required document presence/quality, NIC front/back pairing, name/address/bank-holder alignment, active extraction job gate.
- **Confirmation & Consent**: Snapshot integrity and anti-auto-consent verification.

## External Approvals Pending
Official Sri Lankan bank/branch code lists, IRD TIN regex/applicability, income band thresholds, and final legal wording for PEP/FATCA/CRS remain explicitly marked `pending_approval` and are not fabricated.
