# English application preparation

Use **Fill my application** from chat or from the private review. Approved draft values populate the English application. The next unresolved field appears first. The applicant can inspect or edit grouped answers. The older questionnaire also imports accepted blank editable fields and excludes compliance answers. This import is separate from the broker save.

**Change my name to Saman** opens a proposed change. Confirm and save or type CONFIRM in the composer. A single name can be saved as a draft correction but is flagged for full-name review. The original evidence is preserved. **Clear all details on the application** opens the preparation draft warning and server plan. The plan cannot clear submitted applications, uploaded files or the linked broker record.

## Data contract

The deployed save_application_details function was inspected read-only. It replaces a full object and expects application, details, expected_revision and consent. The new POST /api/intake/application path explicitly sets consent false, verifies identity, ownership, application status and stage, draft revision, prior fields and persisted read-back. Live onboarding is disabled in this workspace. No production writes, approval changes or migrations were made. The old partial answer RPC contract is unsuitable for this operation.

The mapping in src/lib/onboarding/application.ts uses full_name, account_number, investment_profile and is_pep. NIC-derived details remain suggestions. Credentials, unaccepted suggestions, original OCR text and consent are excluded. A Latin-script check asks for English spellings without inventing translations. It cannot establish linguistic accuracy. Bank digits are preserved, including leading zeros. The non-working status used for occupation is displayed for review. Conditional address evidence is a preparation check, not a validated bill date or document approval. Corporate, non-resident and exceptional applications require broker assistance.

## Verification

289 Node tests passed. Type checking, production build and tracked whitespace checks passed. Synthetic mobile and desktop Edge flows exercised local OCR, PDF replacement, the English application card, name proposal and draft clearing warning. Desktop also verified typed name confirmation. The route fixture checked owner isolation, stale revisions, submitted-state protection, disabled live writes, full answer read-back, preserving unrecognized prior fields and consent false. Real broker persistence, all language variants, document authenticity and compliance approval remain unverified. Keep the production gates in remaining-production-blockers.md.
