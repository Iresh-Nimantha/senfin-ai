# Dynamic Input Component Registry

The Generative UI and dynamic form renderer use strict allowlists. Arbitrary HTML, scripts, model-generated JSX, and unregistered component names fail closed to `null`.

## Allowlisted Input Types (`server/questionnaire/field-component-resolver.ts`)
`text`, `textarea`, `email`, `phone`, `numeric`, `currency`, `date`, `select`, `searchable_select`, `radio`, `checkbox`, `multi_select`, `address`, `bank_selector`, `branch_selector`, `document_upload`, `evidence_review`, `conflict_resolution`, `confirmation`.

## Generative UI Card Allowlist (33 Total Types)
Existing Phases 01–12 components (22) plus 11 new Phase 13 adaptive questionnaire cards registered in `src/lib/generative-ui/schemas.ts`, `src/components/generative-ui/registry.tsx`, and `src/lib/generative-ui/fixtures.ts`:
- `DynamicQuestionnaireCard`
- `CategoryInformationCard`
- `ConditionalQuestionCard`
- `SearchableReferenceSelect`
- `AddressFormCard`
- `EmploymentInformationCard`
- `FinancialInformationCard`
- `TaxInformationCard`
- `ComplianceQuestionCard`
- `DraftRecoveryCard`
- `CategoryReviewCard`

## Rendering Safeguards
- Compliance declarations (`pep_declaration`, `tax_residency_outside_sl`) use explicit radio groups with zero pre-selected option.
- Consent (`cds_terms_consent`) uses an unchecked confirmation checkbox requiring an explicit click.
- Verified mobile numbers render read-only (`requires_otp_flow`) inside the questionnaire.
- All inputs bind explicit `<label htmlFor>`, `aria-invalid`, `aria-describedby`, and `role="alert"` error messaging.
