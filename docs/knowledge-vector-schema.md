# Knowledge Base & Vector Schema (`pgvector`)

See reviewed migration: [`supabase/migrations/0005_knowledge_base_pgvector.sql`](../supabase/migrations/0005_knowledge_base_pgvector.sql).

## Extension & Embedding Model Decision

- Extension: `pgvector` installed into isolated schema `extensions` (`CREATE EXTENSION vector WITH SCHEMA extensions`).
- **Selected embedding model:** `intfloat/multilingual-e5-large` (supports English, Sinhala, and Tamil with strong retrieval quality).
- **Fixed vector dimensions:** `1024` (`extensions.vector(1024)`). Do not mix embeddings from different models in the same column.

## Tables

1. `knowledge_sources` — Source registry (`cds_guide`, `senfin_info`, `broker_faq`, `document_requirement`, `validation_guidance`, `approved_policy`) with language (`en`, `si`, `ta`).
2. `knowledge_versions` — Version control, SHA-256 content hash, approval workflow (`draft`, `pending_review`, `approved`, `published`, `superseded`, `rejected`), publisher ID, and `published_at`.
3. `knowledge_chunks` — Page/section citations, text content, generated `tsvector` (`fts`) GIN index, and `vector(1024)` HNSW cosine index.
4. `knowledge_ingestion_jobs` — Track chunk ingestion status, counts, and error messages.

## Hybrid Retrieval & Confidentiality Rules

- Controlled RPC: `public.match_published_knowledge(p_query_text, p_query_embedding, p_language, p_limit)` combining cosine similarity (`0.7`) and PostgreSQL keyword ranking (`0.3`).
- Strictly filters `kv.approval_status = 'published' AND ks.is_active = true`. Unpublished or draft knowledge cannot be retrieved by applicants.
- **Hard ban:** Private applicant KYC documents, extracted PII, and staff notes must **never** be inserted into `knowledge_chunks`.
