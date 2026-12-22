# Private Storage Contract (Phase 10)

## Authoritative Bucket

- **Primary approved bucket**: `cds-private-documents` (private, 10 MiB max, JPEG/PNG/WebP/PDF).
- **Secondary existing bucket**: `cds-documents-private` — preserved read-only; never deleted, renamed, or auto-migrated.

## Server-Controlled Storage Path Convention

- Originals: `applicants/{userId}/applications/{applicationId}/{documentId}/original.{ext}`
- Derived assets: `applicants/{userId}/applications/{applicationId}/{documentId}/processed/{name}.{ext}`
- All path segments must be strict UUIDs; zero NIC numbers, names, phone numbers, or bank account numbers appear in object keys.

## Access & URL Policy

- Signed upload URLs expire in 300 seconds (`SIGNED_UPLOAD_TTL_SECONDS`).
- Signed preview URLs expire in 120 seconds (`SIGNED_PREVIEW_TTL_SECONDS`), emit `Cache-Control: private, no-store, max-age=0`, and are never persisted in chat history or AI memory.
- Service-role keys are never exposed to the browser.
