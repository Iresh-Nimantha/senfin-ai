# Admin Workflow Integration Contract

Preserves strict separation between the applicant app and the separate Senfin CDS Admin Dashboard over the shared Supabase project (`https://iuaezgsihmpenjtswzwa.supabase.co`).

- **Shared identifiers**: `onboarding_applications.id`, `profiles.id` (`auth.users.id`).
- **Shared stages**: `verify`, `complete`, `review`.
- **Shared statuses**: `draft`, `in_progress`, `ready_for_review`, `submitted`, `under_review`, `approved`, `rejected`, `withdrawn`.
- **Responsibility split**: Applicants manage authentication, drafts, document prep, missing info, confirmations, consent, and tracking. Admin staff manage broker assignment, document/application review, formal correction requests (`broker_decision_requests`), approvals, and rejections.
- Return-to-applicant transitions from `submitted` / `under_review` to `in_progress` require an authorized broker decision request.
- Because the Admin Dashboard repository is not mounted inside this container, integration compatibility is enforced against the existing shared table contract and migration drafts.
