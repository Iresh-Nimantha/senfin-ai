# Next-Action Resolver

Implemented in `server/workflow/next-action-resolver.ts`.

Priority order:
1. Authentication (`authenticate`)
2. Mobile OTP verification (`verify_phone`)
3. Application initialization (`initialize_application`)
4. Broker correction requests (`respond_to_broker_correction`)
5. Required document collection / unreadable replacements (`upload_document`, `resolve_document_quality`)
6. Failed or active extraction (`replace_document`, `wait_for_extraction`)
7. Unresolved field conflicts (`resolve_field_conflict`)
8. Missing required fields (`provide_missing_information`)
9. Unconfirmed or invalidated categories (`review_category`, `confirm_category`)
10. Application review (`review_application`)
11. Consent (`provide_consent`, Phase 15 gated)
12. Submission (`submit_application`, Phase 15 gated)

Returns `recommendedTask`, `parallelPermittedTasks`, `allowedActions`, and explicit `blockedActions` with phase-gate reason codes.
