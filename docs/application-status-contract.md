# Application Status Contract

Authoritative shared statuses (`onboarding_applications.status`):
- `draft` — Applicant-editable initial application draft.
- `in_progress` — Applicant-editable active registration.
- `ready_for_review` — Applicant-editable; all required fields/confirmations ready prior to submission.
- `submitted` — Locked for applicant edits; handed off to Senfin staff.
- `under_review` — Locked for applicant edits; active broker/compliance review.
- `approved` — Terminal status set by authorized staff only.
- `rejected` — Terminal status set by authorized staff only.
- `withdrawn` — Terminal status closed prior to approval.

DB stage values remain strictly `verify`, `complete`, and `review` for full compatibility with the separate Senfin CDS Admin Dashboard.
