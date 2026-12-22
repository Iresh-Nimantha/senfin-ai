# Task Continuity

`server/memory/task-continuity.ts` validates pending tasks before presenting or restoring them:

- Tasks older than 14 days are rejected as stale.
- `phone_verification` tasks automatically clear once `applicantContext.phoneVerified === true`.
- `registration_start` tasks clear once an application exists beyond `draft`.
- Editing tasks (`document_upload`, `field_correction`, `category_confirmation`) clear on terminal statuses (`submitted`, `approved`, `rejected`, `completed`).
- `GET /api/assistant/pending-task` and the `get_pending_task` native tool derive the next safe step from authoritative applicant state without ever auto-executing mutations.
