# Validation Context Contract

## Purpose
`ValidationContext` (`server/validation/types.ts`) provides a single normalized, immutable input snapshot consumed by all deterministic validators, confirmation eligibility checks, and readiness assessment.

## Required Fields
- **Identity & Ownership**: `applicationId`, `ownerUserId`, `applicationRevision`, `applicationStatus`, `dbStage`, `isEditable`.
- **Verified Contact**: `authenticatedEmail`, `phoneNumber`, `phoneVerified`.
- **Normalized Fields (`fields`)**: Map of `fieldKey` → `ValidationContextFieldState` (`value`, `maskedValue`, `origin`, `isConfirmed`, `isUnconfirmedSuggestion`, `hasConflict`, `conflictIds`, `isInvalid`, `requiresStaffReview`, `sensitivity`, provenance document refs).
- **Documents (`documents`)**: Array of active and replaced document records with `documentId`, `documentType`, `version`, `status`, `qualityVerdict`, `isReplaced`, `uploadedAt`.
- **Confirmations (`confirmations`)**: Current snapshot confirmation records per category.
- **Background Processing**: `extractionJobsPendingCount`, `extractionJobsFailedCount`.
- **Governance & Flags**: `rulesVersion`, `referenceDataVersion`, `bankRegistryStatus`, `validationServiceAvailable`, `liveSubmissionGateOpen`, `builtAt`.

## Builder
`buildValidationContextForUser()` in `server/validation/validation-service.ts` assembles context strictly scoped to `(applicationId, userId)` using existing Phase 11 (`listExtractionResultsForApplication`, `listAllJobsInMemory`) and Phase 13 questionnaire bundle services. Cross-user access is never merged into context.
