# Application State Machine

Implemented in `server/workflow/state-machine.ts` and enforced in `server/workflow/transition-policy.ts`.

## Supported Transitions
- `draft` -> `in_progress` (`applicant`, `system`)
- `draft` -> `withdrawn` (`applicant`, `authorized_staff`)
- `in_progress` -> `ready_for_review` (`system`)
- `in_progress` -> `withdrawn` (`applicant`, `authorized_staff`)
- `ready_for_review` -> `in_progress` (`applicant`, `system`)
- `ready_for_review` -> `submitted` (`applicant`, gated by `finalSubmissionEnabled` / Phase 15)
- `ready_for_review` -> `withdrawn` (`applicant`, `authorized_staff`)
- `submitted` -> `under_review` (`authorized_staff`)
- `submitted` -> `in_progress` (`authorized_staff`, requires broker decision request)
- `under_review` -> `in_progress` (`authorized_staff`, requires broker decision request)
- `under_review` -> `approved` (`authorized_staff`)
- `under_review` -> `rejected` (`authorized_staff`)

Terminal statuses (`approved`, `rejected`, `withdrawn`) are locked and cannot be reopened. All transitions enforce optimistic concurrency (`expectedRevision === currentRevision`).
