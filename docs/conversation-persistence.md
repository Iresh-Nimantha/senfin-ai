# Conversation Persistence

Persistent conversation management is implemented in `server/memory/conversation-repository.ts` and exposed via `server/routes/phase07-routes.ts`:

- `GET /api/conversations` — Owner-scoped list with search (`q`), archive filter (`true|false|all`), category filter, and pagination (`limit`, `offset`).
- `POST /api/conversations` — Creates a conversation with PII-sanitized title (`sanitizeConversationTitle`).
- `GET /api/conversations/:id` — Returns owned conversation metadata (`404` for missing or non-owned IDs).
- `PATCH /api/conversations/:id` — Rename, recategorize, archive, unarchive, or restore.
- `DELETE /api/conversations/:id` — Soft-deletes by setting `deleted_at`.
- `GET /api/conversations/:id/messages` — Verifies parent conversation ownership before returning paginated `assistant_messages`.

When `senfin_conversations` (draft `0004`) has not yet been deployed to live Supabase, every endpoint honestly returns `status: "schema_pending"` rather than fabricating persistence. Guest sessions remain strictly ephemeral (3-message server-enforced limit).
