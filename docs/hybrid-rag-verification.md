# Hybrid RAG, Embeddings & Groq Verification (Phase 18.2)

**Date:** 2026-12-22

## Groq Model & Live Streaming Verification

- **Initial finding:** Runtime env specified `GROQ_MODEL="llama-3.3-70b-versatile"`, which returned `selectedModelAvailable: false` on the connected Groq account and caused transient 404→fallback failures.
- **Change applied:** Added `RETIRED_GROQ_MODELS` guard in `server/config/env.ts` substituting `openai/gpt-oss-120b` (with safe warning logged in `configIssues`) plus fallback to `openai/gpt-oss-20b` on `MODEL_NOT_FOUND` and pre-stream `RATE_LIMIT` in `server/agent/orchestrator.ts`.
- **Live verification (`/api/dev/agent-diagnostics?probeModels=true`):** `groqModel: "openai/gpt-oss-120b"`, `selectedModelAvailable: true`, `fallbackModelAvailable: true`.
- **Live SSE streaming benchmark (`POST /api/chat`):** `HTTP 200`, **TTFT `1063 ms`**, total **`1090 ms`**, clean `event: done`, zero errors.
- **Tool catalog audit:** `144` unique native tools verified in `AGENT_TOOL_CATALOG` (`25` L0, `86` L1, `33` L2, `0` staff-only exposed). `18` explicit `capability_unavailable`/`schema_pending` references exist for unapproved external integrations (honest gating, no fake responses).

## Hybrid RAG & Gemini Embeddings Implementation

- **`server/rag/chunker.ts`:** Deterministic section/paragraph-aware chunker with SHA-256 content hashes and privacy guard (`assertPublicKnowledgeSafe`) rejecting applicant KYC/PII (`NIC`, emails, `+94`/`07...` phone numbers, `application_id`, `account_number`).
- **`server/rag/embeddings.ts`:** Server-only adapter supporting both `gemini` and `google` `EMBEDDING_PROVIDER` aliases targeting `gemini-embedding-001` with `outputDimensionality: 1024` (matching pgvector `vector(1024)` + HNSW 2000-dim cap). Returns honest `provider_unconfigured` when `EMBEDDING_API_KEY` is absent — never fabricates vectors.
- **`server/rag/hybrid-retrieval.ts`:** Unicode-aware multilingual tokenizer (`en`, Sinhala `\u0D80-\u0DFF`, Tamil `\u0B80-\u0BFF`), cosine vector similarity + weighted keyword ranking, hard `approvalStatus === 'published'` invariant, `sourceTypes`/`versionLabel`/`language` filters, and structured citations.
- **`supabase/migrations/0005_knowledge_base_pgvector.sql`:** Updated default `embedding_model` and header comments to `gemini-embedding-001` (`outputDimensionality: 1024`).
- **Tests added (`tests/phase08.test.ts`):** All passing — covers privacy guard, chunking, `gemini`/`google` alias config, EN/SI/TA retrieval, version/draft filtering, hybrid ranking, and citations.

## External Blockers

- `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`, and `EMBEDDING_API_KEY` are not configured in the sandbox runtime.
- Live `pgvector` extension deployment and approved knowledge corpus ingestion await staging Supabase access.
