# Cross-Field Validation

Implemented in `server/validation/cross-field-validator.ts`.

## Implemented Cross-Field Rules
1. **Correspondence Address (`validateCorrespondenceAddressCross`)**:
   - When `correspondence_same_as_residential` is `'different'` / `'no'`, separate correspondence address fields become conditionally required.
   - When `'same'` / `'yes'`, separate correspondence fields are marked `not_applicable` and excluded from blockers.
2. **Employment Details (`validateEmploymentDetailsCross`)**:
   - When `employment_status` indicates employed/self-employed, `employer_name` (or business name) is required (`EMPLOYER_NAME_REQUIRED`, blocking).
3. **NIC / DOB Consistency (`validateNicDobConsistency`)**:
   - Deterministically compares the birth year encoded in valid old/new Sri Lankan NIC strings against `date_of_birth`. Mismatches raise a `warning` (`NIC_DOB_YEAR_MISMATCH`) so the applicant can inspect rather than silently overwriting either value.
4. **PEP Escalation (`validatePepDetailsCross`)**:
   - When `pep_declaration === 'yes'`, status becomes `requires_review` (`severity: 'requires_staff_review'`), blocking self-approval and routing to Senfin compliance staff.
5. **Foreign Tax Jurisdiction (`validateForeignTaxJurisdiction`)**:
   - When `tax_residency_outside_sl === 'yes'`, flags additional jurisdiction details as required/pending review without inventing foreign TIN regexes.

## Safety Note
Cross-field validators never silently mutate conflicting fields; they emit structured outcomes with `rootCauseKey` and localized remediation messages (`en`, `si`, `ta`).
