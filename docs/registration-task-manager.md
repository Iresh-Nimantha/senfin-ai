# Registration Task Manager

Implemented in `server/workflow/task-manager.ts`.

Generates prioritized deterministic tasks (`authenticate`, `verify_phone`, `initialize_application`, `respond_to_broker_correction`, `upload_document`, `resolve_document_quality`, `replace_document`, `wait_for_extraction`, `resolve_field_conflict`, `provide_missing_information`, `review_category`, `confirm_category`, `review_application`, `provide_consent`, `submit_application`).

Independent tasks carry `canRunInParallel: true` so applicants can continue completing details while background document extraction runs. No sensitive raw field values are stored in task metadata.
