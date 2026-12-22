-- ==============================================================================
-- Migration 0010: Extraction Candidates & Evidence Provenance (REVIEW ONLY)
--
-- Non-destructive review draft extending Phase 06 (0006_extraction_compatibility.sql)
-- to persist candidate-level multi-source extraction evidence without overwriting
-- authoritative confirmed application fields or creating competing job queues.
-- DO NOT apply to production before completing Phase 02 DB audit verification.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.senfin_extraction_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.onboarding_applications(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.senfin_documents(id) ON DELETE CASCADE,
  document_version integer NOT NULL DEFAULT 1,
  extraction_job_id uuid NOT NULL REFERENCES public.extraction_jobs(id) ON DELETE CASCADE,
  field_key text NOT NULL,
  raw_value text NULL,
  normalized_value text NULL,
  source_method text NOT NULL CHECK (
    source_method IN (
      'native_pdf',
      'tesseract_ocr',
      'groq_vision',
      'groq_text_from_ocr',
      'groq_text_from_pdf',
      'deterministic_from_ocr',
      'deterministic_from_pdf',
      'nic_derivation'
    )
  ),
  dependency_group text NOT NULL CHECK (
    dependency_group IN (
      'pdf_text_layer',
      'ocr_tesseract',
      'vision_groq',
      'derived_nic_number'
    )
  ),
  derived_from_candidate_id uuid NULL REFERENCES public.senfin_extraction_candidates(id) ON DELETE SET NULL,
  source_page integer NULL CHECK (source_page IS NULL OR source_page >= 1),
  source_region jsonb NULL,
  supporting_text text NULL,
  engine_identifier text NOT NULL,
  model_identifier text NULL,
  prompt_version text NULL,
  preprocessing_version text NULL,
  reported_confidence numeric(6,2) NULL,
  confidence_type text NOT NULL CHECK (
    confidence_type IN ('ocr_engine_score', 'model_self_report', 'deterministic_rule', 'none')
  ),
  validation_status text NOT NULL CHECK (
    validation_status IN ('valid', 'invalid', 'ambiguous', 'unreadable', 'pending')
  ),
  uncertainty_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_extraction_candidates_app_doc
  ON public.senfin_extraction_candidates (application_id, document_id, field_key);

CREATE INDEX IF NOT EXISTS idx_extraction_candidates_job
  ON public.senfin_extraction_candidates (extraction_job_id);

ALTER TABLE public.senfin_extraction_candidates ENABLE ROW LEVEL SECURITY;

-- Applicant read own candidates strictly via application ownership
DROP POLICY IF EXISTS "applicants_select_own_extraction_candidates" ON public.senfin_extraction_candidates;
CREATE POLICY "applicants_select_own_extraction_candidates"
  ON public.senfin_extraction_candidates
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.onboarding_applications oa
      WHERE oa.id = senfin_extraction_candidates.application_id
        AND oa.user_id = auth.uid()
    )
  );

-- Explicit deny of direct client inserts/updates/deletes (worker/service role writes only)
REVOKE INSERT, UPDATE, DELETE ON public.senfin_extraction_candidates FROM PUBLIC, anon, authenticated;

-- Review note: Confirm broker staff SELECT policy alignment with broker_application_assignments
-- before enabling staff evidence inspection in production.

COMMIT;
