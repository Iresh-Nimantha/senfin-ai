# Application Summary Contract

## Purpose

Defines the deterministic, masked final review payload built by `buildApplicationSummary` (`server/submission/application-summary-service.ts`) and returned by `GET /api/applications/:id/summary` and `GET /api/applications/:id/final-review`.

## Top-Level Structure (`ApplicationSummary`)

- **Identifiers & Versioning**: `applicationId`, `applicationReference`, `applicationStatus`, `dbStage`, `applicationRevision`, `rulesVersion`, `consentRegistryVersion`, `generatedAt`.
- **Applicant Display**: `applicantDisplayName`.
- **Categorized Data**: `categories: ApplicationSummaryCategory[]` — each entry carries `categoryKey`, localized `title`, `fields`, `confirmationStatus` (`confirmed | unconfirmed | invalidated | not_required`), `snapshotHashPrefix`, `validationStatus`, `blockingCount`, `warningCount`, and `editable`.
- **Field Masking**: Each `ApplicationSummaryField` exposes `fieldKey`, localized `label`, `maskedDisplayValue`, `hasValue`, `origin`, `sensitivity`, `isConfirmed`, and `hasConflict`. Sensitive identifiers (such as NIC and bank account numbers) are masked in summary projections (for example, `••••3456`) while preserving exact strings (including leading zeros like `"00123456"`) during authorized inline editing.
- **Document Summary**: `documentSummary` includes `totalActive`, `pendingProcessingCount`, `replacementRequiredCount`, and `items: ApplicationSummaryDocumentItem[]`. Superseded/replaced documents (`isReplaced === true`) are excluded from active evidence. Every item sets `legallyVerified: false` and `accessMode: 'private_short_lived'`.
- **Confirmation & Validation Summaries**: `confirmationSummary` (`confirmedCount`, `requiredCount`, `invalidatedCategories`, `unconfirmedCategories`), `validationSummary`, `outstandingWarnings`, and `staffReviewRequirements`.
- **Broker Routing**: `brokerSummary` resolves Senfin Securities Limited and any existing adviser/branch assignment conservatively without fabricating staff members.
- **Consents & Readiness**: `consentRequirements: EvaluatedConsentRequirement[]`, `readinessState: SubmissionReadinessState`, and `externalCdsApiConnected: false`.

## Safe Model Projection (`projectSummaryForModel`)

When summary context is passed to the conversational assistant, `projectSummaryForModel(summary)` strips raw sensitive values (verified by unit test: neither full NIC `199412345678` nor full bank account `00123456` appears in the serialized projection). The model only receives masked, read-only review state and cannot mutate records or execute submission directly.

## Caching & Privacy

All summary endpoints respond with `Cache-Control: private, no-store, max-age=0` after verifying authentication and application ownership.
