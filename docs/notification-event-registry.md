# Notification Event Registry — Phase 16

## Registered Events (`server/notifications/types.ts` & `notification-event-registry.ts`)
All 12 committed domain events mapped in Phase 16:
1. `application.submitted`
2. `application.review_started`
3. `application.approved`
4. `application.rejected`
5. `application.withdrawn`
6. `broker.message_received`
7. `broker.adviser_assigned`
8. `broker.assignment_updated`
9. `document.processing_completed`
10. `document.processing_failed`
11. `correction.requested`
12. `correction.resubmitted`

## Priority Levels
`informational`, `normal`, `action_required`, `urgent`.

## Action Routing
`open_application_status`, `open_messages`, `open_adviser`, `open_documents`, `open_correction_request`, `none`.
