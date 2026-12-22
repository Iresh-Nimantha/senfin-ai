# Field Validation Policy

Implemented in `server/validation/field-validator.ts`.

## Strict String Handling for Identifiers
- Identifiers (`nic_number`, `tin_number`, `dividend_bank_account`, postal codes) are validated **strictly as strings**.
- Leading zeros (e.g., `"00123456"`) are preserved end-to-end and never coerced to JavaScript numbers.
- Scientific notation (e.g., `"1.23E+7"`) is explicitly rejected with `IDENTIFIER_INVALID_DIGITS`.

## Core Field Checks
- **Required & Confirmed Fields**: Rejects missing values, flags unresolved conflicts (`conflict:<fieldKey>`), and distinguishes unconfirmed OCR/AI suggestions from applicant-confirmed entries.
- **NIC Format**: Validates accepted Sri Lankan old (9 digits + `V`/`X`) and new (12 digits) structural patterns as uppercase strings without claiming live government registry verification.
- **Email Format**: Standard structural email check on authenticated/entered address.
- **Mobile Phone OTP**: Requires `phoneVerified === true`; unverified phone numbers produce blocking `PHONE_OTP_NOT_VERIFIED`.
- **ISO Dates**: Validates calendar-real `YYYY-MM-DD` dates without timezone drift.
- **Bank & Branch Directory**: Reads `.banks` and `.branches` from the approved reference wrapper. When the official Sri Lankan seed directory is empty (`pending_approved_seed`), checks honestly return `pending` rather than fabricating bank/branch codes.

## Tax & Compliance Delegation
TIN inference guards live in `server/validation/tax-validator.ts`; compliance no-default and explicit-selection rules live in `server/validation/compliance-validator.ts`.
