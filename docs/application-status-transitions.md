# Application Status Transitions

## Centralized Transition Matrix

Implemented in `server/submission/application-status-service.ts`, reusing existing DB status values from `src/lib/supabase/types.ts`:

| From Status | Permitted Target Statuses |
| --- | --- |
| `draft` | `in_progress`, `ready_for_review`, `withdrawn` |
| `in_progress` | `ready_for_review`, `withdrawn` |
| `ready_for_review` | `in_progress`, `submitted`, `withdrawn` |
| `submitted` | `under_review`, `withdrawn` |
| `under_review` | `approved`, `rejected`, `withdrawn` |
| `approved` | *(terminal — none)* |
| `rejected` | *(terminal — none)* |
| `withdrawn` | *(terminal — none)* |

## Actor Restrictions

`APPLICANT_PERMITTED_TARGETS = ['in_progress', 'ready_for_review', 'submitted', 'withdrawn']`.

- Applicants **can** transition `ready_for_review → submitted` exclusively through `executeAtomicSubmissionTransaction`.
- Applicants **cannot** transition directly to `under_review`, `approved`, or `rejected` (verified by unit tests in `tests/phase15.test.ts`).
- Staff/broker transitions (`submitted → under_review → approved | rejected`) are reserved for the separate authorized Admin Dashboard workflow.

## Mapping to 5-Stage UI (`mapDbStatusToUiStage`)

| DB Status | UI Stage (`UI_STAGE_IDS`) |
| --- | --- |
| `draft` | `identity_contact` |
| `in_progress` | `missing_info_validation` |
| `ready_for_review`, `submitted`, `under_review`, `approved`, `rejected`, `withdrawn` | `review_consent_submission` |

## Localized Display Labels (`getStatusDisplayLabel`)

Every DB status provides accurate English, Sinhala, and Tamil display text via `GET /api/applications/:id/status` (for example, `submitted` → `"Submitted to Senfin"` / `"Senfin වෙත ඉදිරිපත් කරන ලදී"` / `"Senfin க்கு சமர்ப்பிக்கப்பட்டது"`).
