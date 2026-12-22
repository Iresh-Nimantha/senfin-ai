# Field Priority Policy

Implemented in `/server/reconciliation/source-priority-policy.ts`. Deliberately uses **field-specific** priority orders rather than one universal ranking:

- `full_legal_name`: rejects `authenticated_account` (Google profile name is never treated as verified legal identity).
- `verified_phone_number`: accepts only `verified_contact` or `authorized_staff_correction`.
- `tin_number`: forbids `deterministic_derivation` (never derived from NIC).
- `date_of_birth`: visible NIC DOB takes precedence over NIC-derived DOB; derived serves as cross-check/suggestion.
- **Protected origins**: `applicant_confirmed` and `authorized_staff_correction` are never silently overwritten by newer document extractions.
