# Extraction Job Architecture

Implemented in `/server/extraction/extraction-job-service.ts` and `/server/extraction/extraction-repository.ts`.

## Database Compatibility
- Reuses existing `public.extraction_jobs` and `public.senfin_extracted_fields` tables — **no competing queue**.
- Attempts existing RPCs `claim_extraction_job` and `finish_extraction_job` when connected and permitted.
- Review-only SQL draft `/supabase/migrations/0010_extraction_candidates_provenance_review.sql` defines `senfin_extraction_candidates` with RLS read-only for owning applicants. Zero unapproved migrations have been applied to production.

## Job Lifecycle Mapping
- `queued` → DB `queued`
- `claimed`, `running` → DB `processing`
- `completed`, `needs_review` → DB `completed`
- `failed_retryable`, `failed_terminal`, `cancelled` → DB `failed`

## Reliability & Concurrency
- **Idempotency key**: `${documentId}:r${documentVersion}:ocr:${pipelineVersion}` prevents duplicate jobs.
- **Atomic claiming & worker leases**: `90s` bounded lease prevents concurrent double-processing.
- **Stale job recovery**: `recoverStaleJobs()` re-queues expired leases up to `maxAttempts = 3`.
- **Superseded version check**: Refuses to claim jobs whose `documentVersion !== activeDocumentVersion`.
- **Retry strategy**: Non-retryable errors (`PASSWORD_PROTECTED_PDF`, `CORRUPTED_FILE`, `UNSUPPORTED_DOCUMENT`, `EXTERNAL_AI_NOT_APPROVED`, `INVALID_MODEL_OUTPUT`, `SUPERSEDED_VERSION`) terminate immediately; transient errors back off exponentially up to 3 attempts.
- **Process-local fallback note**: Until production Supabase schema/RLS audit clears, pending job/candidate sidecar records are held in an ephemeral in-memory map inside the server process. Multi-instance production deployments should migrate this cache to Redis/PostgreSQL tables once migrations `0006` and `0010` are approved and applied.
