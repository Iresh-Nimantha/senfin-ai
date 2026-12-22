# Conflict Resolution Workflow

Implemented in `/server/reconciliation/conflict-resolution-service.ts` and exposed via `POST /api/applications/:id/resolve-conflict`.

- Requires authenticated owner session, trusted origin (CSRF protection), valid UUID, and matching `expectedRevision` (optimistic concurrency returns `409 REVISION_CONFLICT` on mismatch).
- Supported actions: `select_candidate`, `enter_corrected_value`, `replace_document`, `request_staff_review`, `acknowledge_info`.
- Records immutable `ConflictHistoryEntry` preserving `previousStatus`, `newStatus`, `actorUserId`, `actorRole`, `reason`, `ruleVersion`, `revision`, and timestamp. Never deletes prior conflict records.
