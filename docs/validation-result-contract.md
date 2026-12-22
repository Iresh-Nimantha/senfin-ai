# Validation Result Contract

## Run Record (`ValidationRunRecord`)
Tracks each validation execution with `runId`, `applicationId`, `ownerUserId`, `trigger`, `scope`, `targetCategoryKey`, `affectedRuleIds`, `affectedFieldKeys`, `rulesVersion`, `validationEngineVersion`, `referenceDataVersion`, `applicationRevision`, `startedAt`, `completedAt`, `status` (`completed` | `partial` | `unavailable`), `summary`, and `isStale`.

## Result Record (`ValidationResultRecord`)
Each executed rule yields:
- `resultId`, `runId`, `ruleId`, `ruleVersion`, `scope`, `categoryKey`
- `rootCauseKey` (used for deterministic deduplication)
- `fieldKeys` (affected fields)
- `status`: `passed` | `failed` | `warning` | `pending` | `not_applicable` | `requires_review` | `unavailable`
- `severity`: `informational` | `warning` | `blocking` | `requires_staff_review` | `pending` | `system_unavailable`
- `blocksCategoryConfirmation`, `blocksFinalReadiness`
- `userMessage`: Localized `{ en, si, ta }` safe message (no raw sensitive identifiers)
- `technicalReasonCode`: Stable machine-readable code (e.g., `PHONE_OTP_NOT_VERIFIED`, `IDENTIFIER_INVALID_DIGITS`)
- `evidenceRefs`: Document ID/type/version/page/origin references
- `recommendedAction`: Action type, target field/category/document, `requiresExplicitConfirmation: true`
- `sensitivity` (`public` | `internal` | `pii` | `restricted_financial` | `restricted_identity`) and `maskedValueHint`

## Model-Safe Projection
`sanitizeValidationResultsForModel()` strips raw sensitive numbers (NIC, TIN, bank account digits) and exposes only masked hints and localized reason codes to conversational agents.
