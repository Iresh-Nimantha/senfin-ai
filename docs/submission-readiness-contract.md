# Submission Readiness Contract

## Overview

`evaluateSubmissionReadiness` (`server/submission/submission-readiness-service.ts`) performs a fresh server-side validation and consent check to classify an application into exactly one deterministic `SubmissionReadinessState`. No readiness value is hardcoded or delegated to the LLM.

## Readiness States

| State | Meaning |
| --- | --- |
| `incomplete` | Required applicant answers or supporting documents are still missing. |
| `processing` | Active document extraction or background jobs have not finished. |
| `blocked` | One or more blocking validation errors or unapproved live legal gates prevent submission. |
| `ready_for_final_review` | Validation passes, awaiting category confirmations or final review. |
| `ready_for_consent` | Categories confirmed; one or more mandatory legal agreements await explicit acceptance. |
| `ready_for_submission` | All required fields, documents, validations, category confirmations, and mandatory consents are satisfied. |
| `submitted` | A committed `SubmissionRecord` already exists; applicant edits are locked. |
| `unavailable` | Authoritative validation or registry data is unavailable; fails closed. |

## Output Structure (`SubmissionReadinessResult`)

- `applicationId`, `applicationRevision`, `rulesVersion`, `consentRegistryVersion`, `evaluatedAt`
- `readinessState`, `mappedDbStatus`, `mappedDbStage`
- `blockingIssues`, `pendingRequirements`, `warnings` (each with `ruleId`, `categoryKey`, `technicalReasonCode`, and localized `message`)
- `requiredConfirmations: FieldCategory[]`
- `requiredConsents: string[]`
- `staffReviewRequirements: string[]` (e.g., `PEP = Yes` compliance review flag)
- `permittedActions: string[]`
- `liveSubmissionGateOpen: boolean`
- `externalCdsApiConnected: false`

## Status Mapping

Implemented in `server/submission/application-status-service.ts`:
- Committed or terminal DB statuses (`submitted`, `under_review`, `approved`, `rejected`, `withdrawn`) remain unchanged and map to DB stage `review`.
- `ready_for_final_review`, `ready_for_consent`, and `ready_for_submission` map to DB status `ready_for_review` (`stage: 'review'`).
- Other editable states map to DB status `in_progress` (`stage: 'complete'`).

## Commit-Time Re-Evaluation

Readiness is re-evaluated inside `executeAtomicSubmissionTransaction` after acquiring the per-application lock. Submission proceeds only when the fresh evaluation returns `ready_for_submission`.
