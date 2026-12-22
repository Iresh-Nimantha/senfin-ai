-- ==============================================================================
-- Migration 0005: Versioned Knowledge Base & pgvector (REVIEW ONLY)
--
-- Embedding model selection BEFORE fixing dimensions:
--   Primary multilingual model (EN / SI / TA): gemini-embedding-001 (outputDimensionality: 1024)
--   Vector dimensions: 1024 (fits pgvector HNSW 2000-dim cap for `vector`). Do NOT mix dimensions.
--
-- SECURITY: Private applicant KYC documents and PII must NEVER be inserted into
-- knowledge_chunks. Only published, staff-approved versions are retrievable.
-- ==============================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.knowledge_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE,
  title text NOT NULL,
  source_type text NOT NULL
    CHECK (source_type IN ('cds_guide', 'senfin_info', 'broker_faq', 'document_requirement', 'validation_guidance', 'approved_policy')),
  language text NOT NULL CHECK (language IN ('en', 'si', 'ta')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.knowledge_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES public.knowledge_sources(id) ON DELETE CASCADE,
  version_label text NOT NULL,
  approval_status text NOT NULL DEFAULT 'draft'
    CHECK (approval_status IN ('draft', 'pending_review', 'approved', 'published', 'superseded', 'rejected')),
  content_sha256 text NOT NULL,
  approved_by uuid NULL REFERENCES auth.users(id),
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, version_label)
);

CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.knowledge_versions(id) ON DELETE CASCADE,
  language text NOT NULL CHECK (language IN ('en', 'si', 'ta')),
  page_ref integer NULL,
  section_ref text NULL,
  content text NOT NULL,
  content_sha256 text NOT NULL,
  embedding_model text NOT NULL DEFAULT 'gemini-embedding-001',
  embedding extensions.vector(1024) NULL,
  fts tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(section_ref, '') || ' ' || content)) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_fts
  ON public.knowledge_chunks USING gin (fts);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
  ON public.knowledge_chunks USING hnsw (embedding extensions.vector_cosine_ops)
  WHERE embedding IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.knowledge_ingestion_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.knowledge_versions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  chunk_count integer NOT NULL DEFAULT 0,
  error_message text NULL,
  started_at timestamptz NULL,
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- RLS: Applicants see ONLY published & approved knowledge; writes are staff/service only.
ALTER TABLE public.knowledge_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_ingestion_jobs ENABLE ROW LEVEL SECURITY;

REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE
  public.knowledge_sources, public.knowledge_versions,
  public.knowledge_chunks, public.knowledge_ingestion_jobs
  FROM anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.knowledge_sources, public.knowledge_versions,
  public.knowledge_chunks, public.knowledge_ingestion_jobs
  FROM anon, authenticated;

CREATE POLICY knowledge_sources_read_published ON public.knowledge_sources
  FOR SELECT TO authenticated
  USING (
    is_active = true AND EXISTS (
      SELECT 1 FROM public.knowledge_versions kv
      WHERE kv.source_id = knowledge_sources.id AND kv.approval_status = 'published'
    )
  );

CREATE POLICY knowledge_versions_read_published ON public.knowledge_versions
  FOR SELECT TO authenticated
  USING (approval_status = 'published');

CREATE POLICY knowledge_chunks_read_published ON public.knowledge_chunks
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.knowledge_versions kv
      WHERE kv.id = knowledge_chunks.version_id AND kv.approval_status = 'published'
    )
  );

-- Controlled hybrid retrieval RPC (keyword + cosine similarity, strictly published-only)
CREATE OR REPLACE FUNCTION public.match_published_knowledge(
  p_query_text text,
  p_query_embedding extensions.vector(1024) DEFAULT NULL,
  p_language text DEFAULT 'en',
  p_limit integer DEFAULT 6
)
RETURNS TABLE (
  chunk_id uuid,
  source_title text,
  source_type text,
  language text,
  section_ref text,
  page_ref integer,
  content text,
  combined_score double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT
    kc.id,
    ks.title,
    ks.source_type,
    kc.language,
    kc.section_ref,
    kc.page_ref,
    kc.content,
    (
      CASE
        WHEN p_query_embedding IS NOT NULL AND kc.embedding IS NOT NULL
        THEN (1 - (kc.embedding <=> p_query_embedding)) * 0.7
        ELSE 0.0
      END
      + COALESCE(ts_rank_cd(kc.fts, websearch_to_tsquery('simple', coalesce(p_query_text, ''))), 0.0) * 0.3
    ) AS combined_score
  FROM public.knowledge_chunks kc
  JOIN public.knowledge_versions kv ON kv.id = kc.version_id
  JOIN public.knowledge_sources ks ON ks.id = kv.source_id
  WHERE kv.approval_status = 'published'
    AND ks.is_active = true
    AND (p_language IS NULL OR kc.language = p_language)
  ORDER BY combined_score DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 20);
$$;

REVOKE EXECUTE ON FUNCTION public.match_published_knowledge(text, extensions.vector, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_published_knowledge(text, extensions.vector, text, integer) TO authenticated;

COMMIT;
