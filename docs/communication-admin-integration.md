# Communication Admin Integration — Phase 16

## Single Shared Backend
- Preserves the separate Senfin Admin Dashboard completely intact.
- Does NOT introduce a duplicate staff console, staff auth database, or separate messaging tables.

## Staff Message Path (`recordAuthorizedStaffMessage`)
- Designed for staff actions originating from the authorized Admin Dashboard.
- Enforces active staff flag, AAL2 when required, messaging permission, broker company scope, branch scope, and assignment scope before persisting.
- Supports `idempotentReplay` via `(applicationId, staffUserId, clientRequestId)` and blocks formal workflow message types unless `isFormalWorkflowOrigin: true`.

## External Boundary
- Direct end-to-end tests against the separate Admin Dashboard repository require cross-repo staging integration after migration `0014` review and approval.
