# Questionnaire Validation Policy

Client validation (`src/lib/questionnaire/client-schema.ts`) gives immediate inline feedback, but authoritative validation always executes on the server (`server/questionnaire/answer-validator.ts`) before any preparation or persistence step.

## Core Validation Rules
- **Field allowlist**: Rejects any `fieldKey` not defined in `QUESTIONNAIRE_FIELD_TEMPLATES` (`FIELD_NOT_ALLOWED`).
- **OTP-protected phone guard**: Rejects edits to `verified_phone_number` inside the questionnaire (`PHONE_OTP_REQUIRED`); changes must go through SMS OTP verification in Profile settings.
- **Leading-zero preservation**: `nic_number`, `tin_number`, `dividend_bank_account`, and postal codes are normalized strictly as strings with leading zeros intact (`00123456`, `091234567V`, `00700`).
- **Sri Lankan NIC**: Validates 9 digits + `V`/`X` or 12 digits (uppercased, spaces stripped).
- **Dates**: Reuses Phase 11/12 `validateIsoOrRawDate` (`normalizedIso`), rejecting malformed calendar dates and future dates of birth.
- **Option membership**: Enforces values strictly within `allowedOptions` when defined.
- **Bank & branch reference**: Enforces directory membership and parent-bank scoping only when the official approved reference seed is loaded (`approvalStatus === 'approved_loaded'`). While `pending_approved_seed`, user-entered names are kept verbatim without fabricating codes.
- **Explicit compliance/consent**: Booleans and legal declarations require explicit applicant selection (`EXPLICIT_CHOICE_REQUIRED`).
- **Pending official rules**: `tin_number` and `income_range` emit warnings and remain unblocked for preview until official applicability/format rules and income bands are supplied.
