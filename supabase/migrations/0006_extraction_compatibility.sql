-- ==============================================================================
-- Migration 0006: Hybrid Extraction Compatibility (REVIEW ONLY)
--
-- Adds non-destructive provenance, idempotency, and confirmed-value protection
-- on existing extraction_jobs, senfin_documents, and senfin_extracted_fields.
-- Verify exact existing column names with 00_readonly_audit.sql before applying.
-- ==============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.senfin_documents') IS NOT NULL THEN
    ALTER TABLE public.senfin_documents
      ADD COLUMN IF NOT EXISTS document_revision integer NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS file_sha256 text NULL,
      ADD COLUMN IF NOT EXISTS verified_mime_type text NULL,
      ADD COLUMN IF NOT EXISTS signature_verified boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS authoritative_bucket text NULL
        CHECK (authoritative_bucket IS NULL OR authoritative_bucket IN ('cds-documents-private', 'cds-private-documents'));
  END IF;

  IF to_regclass('public.extraction_jobs') IS NOT NULL THEN
    ALTER TABLE public.extraction_jobs
      ADD COLUMN IF NOT EXISTS idempotency_key text NULL,
      ADD COLUMN IF NOT EXISTS attempt_number integer NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS extraction_method text NULL
        CHECK (extraction_method IS NULL OR extraction_method IN ('ocr', 'groq_vision', 'groq_text', 'native_pdf_text')),
      ADD COLUMN IF NOT EXISTS engine_version text NULL,
      ADD COLUMN IF NOT EXISTS model_version text NULL,
      ADD COLUMN IF NOT EXISTS last_error text NULL;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_extraction_jobs_idempotency
      ON public.extraction_jobs (idempotency_key)
      WHERE idempotency_key IS NOT NULL;
  END IF;

  IF to_regclass('public.senfin_extracted_fields') IS NOT NULL THEN
    ALTER TABLE public.senfin_extracted_fields
      ADD COLUMN IF NOT EXISTS extraction_method text NULL
        CHECK (extraction_method IS NULL OR extraction_method IN ('ocr', 'groq_vision', 'groq_text', 'native_pdf_text', 'manual_entry')),
      ADD COLUMN IF NOT EXISTS raw_value text NULL,
      ADD COLUMN IF NOT EXISTS suggested_value text NULL,
      ADD COLUMN IF NOT EXISTS page_ref integer NULL,
      ADD COLUMN IF NOT EXISTS evidence_ref text NULL,
      ADD COLUMN IF NOT EXISTS engine_version text NULL,
      ADD COLUMN IF NOT EXISTS model_version text NULL,
      ADD COLUMN IF NOT EXISTS validation_status text NOT NULL DEFAULT 'pending'
        CHECK (validation_status IN ('pending', 'valid', 'invalid', 'conflict', 'needs_review')),
      ADD COLUMN IF NOT EXISTS applicant_correction text NULL,
      ADD COLUMN IF NOT EXISTS is_conflicting boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- Prevent automated extraction jobs from silently overwriting confirmed values.
CREATE OR REPLACE FUNCTION public.senfin_protect_confirmed_extracted_field()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.confirmed = true AND current_user NOT IN ('postgres') THEN
    IF NEW.normalized_value IS DISTINCT FROM OLD.normalized_value
       OR NEW.confirmed = false THEN
      RAISE EXCEPTION 'Confirmed extracted field % cannot be silently overwritten. Create a new revision or require explicit applicant re-confirmation.', OLD.field_key;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.senfin_protect_confirmed_extracted_field() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regclass('public.senfin_extracted_fields') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_senfin_protect_confirmed_field ON public.senfin_extracted_fields;
    CREATE TRIGGER trg_senfin_protect_confirmed_field
      BEFORE UPDATE ON public.senfin_extracted_fields
      FOR EACH ROW
      EXECUTE FUNCTION public.senfin_protect_confirmed_extracted_field();
  END IF;
END $$;

-- Document type constraint review note:
-- Inspect existing check constraint on senfin_documents.document_type before adding
-- approved types such as 'tin_evidence'. Do NOT blindly drop existing constraints.

COMMIT;
