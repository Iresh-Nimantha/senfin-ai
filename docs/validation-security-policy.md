# Validation Security Policy

## Authentication, Ownership & API Protection
All 10 Phase 14 REST endpoints in `server/routes/phase14-routes.ts` enforce:
- Authenticated session checks and strict `(applicationId, userId)` ownership scoping (cross-user preparation/confirmation returns `FORBIDDEN`).
- Zod strict input validation (`server/validation/schemas.ts`) rejecting unknown fields and malformed UUIDs/hashes.
- Origin/CSRF validation and rate limiting matching existing server middleware.
- Explicit confirmation booleans (`explicitConfirmation: true`), expected revision checks, and full 64-character SHA-256 snapshot verification on confirmation commits.

## Sensitive Data Protection
- NIC numbers, TIN numbers, and bank account numbers are validated strictly as strings (leading zeros preserved) and masked (`••••1234`) in model-facing outputs.
- `sanitizeValidationResultsForModel()` strips raw sensitive values before any tool response can reach an LLM prompt.
- Validation and audit messages never embed raw KYC identifiers or secrets.

## Anti-Tampering & Anti-Bypass Controls
- No `eval`, dynamic SQL, or LLM-controlled rule approval.
- Only active rules with authoritative status (`approved_regulatory`, `approved_broker`, or `technical`) can block onboarding.
- Final consent acceptance and external CDS submission remain disabled (`finalSubmissionEnabled: false`) pending Phase 15.
