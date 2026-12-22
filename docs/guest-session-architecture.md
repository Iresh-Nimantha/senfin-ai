# Guest Session Architecture

## Server-Authoritative Enforcement

- Anonymous guest sessions are keyed by a cryptographically random 32-byte cookie (`senfin_guest_sid`), stored server-side as a SHA-256 hash in a bounded TTL map (24-hour expiration, max 10,000 entries).
- Maximum **3 accepted guest user messages** (`GUEST_MESSAGE_LIMIT = 3`).
- `POST /api/chat` reserves a slot **atomically** via `consumeGuestMessageSlot` before invoking the AI provider:
  - Duplicate retries with the same `clientMessageId` do **not** double-count.
  - Exceeding 3 accepted messages returns HTTP `429` with `code: 'GUEST_LIMIT_REACHED'`.
  - If the upstream AI call fails, `rollbackGuestMessageSlot` releases the slot so failed requests are never charged.
- Refreshing the browser preserves the server-side cookie and does **not** reset the count.

## Controlled Guest-to-Authenticated Claiming (`POST /api/guest/claim`)

- Requires verified authenticated session (`401` if guest).
- Enforces CSRF `Origin` validation (`403` on mismatch).
- Locks the guest session to the claiming user's UUID (`claimedByUserId`). A second account attempting to claim the same guest session receives HTTP `409`.
- Retrying claim by the same user is idempotent.
- Clears `senfin_guest_sid` cookie after claim.
- Attempts authorized insert into `assistant_messages`; if the shared table schema differs or blocks insert under RLS, reports `persistenceStatus: 'schema_pending'` truthfully rather than fabricating persistence.
