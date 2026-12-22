# Tool Authorization Policy

Implemented centrally in `server/agent/authorization.ts` (`authorizeToolExecution`).

## Privilege Levels
- **Level 0 (Guest)**: Permitted public reference tools only (`search_*`, `get_required_documents`, `get_registration_requirements`, `get_registration_progress`, `get_verification_status`, `get_allowed_actions`, `get_next_action`, `get_broker_information`, `get_recent_conversation_context`).
- **Level 1 (Google Authenticated)**: Adds read access to own profile, preferences, verification card prep, application status, documents, broker assignment, staff messages, correction requests, and memory check.
- **Level 2 (Mobile Verified via SMS OTP)**: Required for restricted application details, extraction/conflict lookups, and all onboarding mutation preparations (`prepare_registration_start`, `prepare_document_upload`, `prepare_field_update`, `prepare_category_confirmation`, `prepare_staff_reply`).
- **Staff-Only Tools**: Strictly prohibited (`STAFF_TOOL_FORBIDDEN`) and never registered or bound for ordinary applicant sessions.

## Enforcement Guarantees
- Model-supplied `userId` or `ownerId` arguments are ignored; ownership comes strictly from `InternalAuthorizationContext` derived from the verified Supabase Auth session.
- Submitted/terminal applications block editable mutations with `APPLICATION_LOCKED`.
- Feature security gates (`ENABLE_LIVE_ONBOARDING`, `ENABLE_DOCUMENT_UPLOADS`) are checked independently for write/upload preparations.
- High-impact mutations are separated into `prepare_*` tools requiring explicit user confirmation in the UI.
