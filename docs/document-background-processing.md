# Document Background Processing (Phase 10)

Implemented in `/server/documents/job-signer.ts` and `POST /api/jobs/process-document`.

- Uses HMAC-SHA256 signature verification (`x-senfin-job-signature`) with constant-time comparison (`crypto.timingSafeEqual`).
- Uses `DOCUMENT_JOB_SIGNING_SECRET` (or in-memory ephemeral fallback when unset in dev).
- Enforces a 5-minute clock-skew window and nonce replay rejection.
- Uses bounded exponential retry backoff (`1s` to `30s`, max 5 attempts).
- Single authoritative `extraction_jobs` idempotency key convention: `extract:{applicationId}:{documentId}:v{version}:{sha256_prefix16}` preventing duplicate jobs from DB triggers + app code.
- Phase 10 prepares extraction eligibility without marking Phase 11 OCR extraction complete.
