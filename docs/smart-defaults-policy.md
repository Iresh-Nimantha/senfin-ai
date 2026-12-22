# Smart Defaults Policy

Implemented in `/server/reconciliation/smart-defaults-engine.ts` (`2026.12.1-defaults`).

- **Permitted safe defaults** (always `requiresApplicantConfirmation: true`, `autoConfirmed: false`):
  - `email_address` (from authenticated account)
  - `verified_phone_number` (from OTP-verified contact)
  - `name_with_initials` & `surname` (derived from identity document legal name — never Google profile name)
  - `date_of_birth` (derived from NIC number only when visible DOB is absent)
  - `correspondence_address_line1` (only when `correspondence_same_as_residential === true`)
- **Explicitly prohibited defaults** (enforced in both engine and `POST /api/applications/:id/confirm-defaults`):
  `employment_status`, `occupation`, `employer_name`, `monthly_income`, `annual_income`, `source_of_funds`, `source_of_wealth`, `investment_objectives`, `investment_experience`, `risk_tolerance`, `pep_declaration`, `fatca_declaration`, `crs_declaration`, `tax_residency`, `beneficial_ownership`, `cds_terms_consent`, `legal_agreement_acceptance`, `privacy_consent`, `tin_number`.
