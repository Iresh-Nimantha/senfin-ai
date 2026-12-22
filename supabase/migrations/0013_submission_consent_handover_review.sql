-- ============================================================================
-- Senfin AI CDS Onboarding Assistant — Phase 15 Review-Only Migration Draft
-- FILE: supabase/migrations/0013_submission_consent_handover_review.sql
-- STATUS: NOT EXECUTED — REQUIRES DBA, SECURITY, & LEGAL COMPLIANCE REVIEW
-- ============================================================================
-- Purpose:
--   Additive, non-destructive schema extensions and reconciliation checklist
--   for final review, versioned digital consent, immutable submission snapshots,
--   idempotent atomic submission, and durable broker handover outbox events.
--
-- Legacy tables requiring read-only audit before any reuse/deprecation:
--   - public.submissions
--   - public.status_history
--   - public.consents
--   - public.applications
--   - public.validation_runs
--   - public.validation_results
--
-- Existing database functions requiring SECURITY DEFINER / search_path audit:
--   - public.submit_reviewed_application
--   - public.save_application_details
--   - public.check_submission_confirmations
--   - public.protect_broker_status
--   - public.broker_can_access
--   - public.broker_has_permission
--   - public.broker_owns_application
--   - public.get_my_broker_information
--   - public.is_submitted_document
-- ============================================================================

-- 1. Proposed additive columns for existing public.senfin_consents (review only)
ALTER TABLE public.senfin_consents
  ADD COLUMN IF NOT EXISTS content_hash text CHECK (content_hash IS NULL OR content_hash ~ '^[a-f0-9]{64}$'),
  ADD COLUMN IF NOT EXISTS language text CHECK (language IS NULL OR language IN ('en', 'si', 'ta')),
  ADD COLUMN IF NOT EXISTS acceptance_method text,
  ADD COLUMN IF NOT EXISTS application_snapshot_hash text CHECK (application_snapshot_hash IS NULL OR application_snapshot_hash ~ '^[a-f0-9]{64}$'),
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invalidated', 'superseded')),
  ADD COLUMN IF NOT EXISTS invalidated_at timestamptz,
  ADD COLUMN IF NOT EXISTS invalidation_reason text;

-- 2. Proposed immutable submission snapshot table (UUID-based authoritative link)
CREATE TABLE IF NOT EXISTS public.submission_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  submission_reference text NOT NULL UNIQUE,
  application_id uuid NOT NULL REFERENCES public.onboarding_applications(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  application_revision integer NOT NULL CHECK (application_revision >= 0),
  rules_version text NOT NULL,
  consent_registry_version text NOT NULL,
  snapshot_schema_version text NOT NULL DEFAULT '1.0.0',
  snapshot_payload jsonb NOT NULL,
  snapshot_hash text NOT NULL CHECK (snapshot_hash ~ '^[a-f0-9]{64}$'),
  idempotency_key text NOT NULL,
  review_queue text NOT NULL CHECK (review_queue IN ('assigned_adviser', 'unassigned_review_queue')),
  external_cds_status text NOT NULL DEFAULT 'not_submitted_external_api_unavailable',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id),
  UNIQUE (owner_user_id, application_id, idempotency_key)
);

-- 3. Proposed durable broker handover transactional outbox table
CREATE TABLE IF NOT EXISTS public.submission_handover_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_version text NOT NULL DEFAULT '1.0.0',
  event_type text NOT NULL DEFAULT 'broker.handover.requested',
  submission_id uuid NOT NULL REFERENCES public.submission_snapshots(id) ON DELETE RESTRICT,
  application_id uuid NOT NULL REFERENCES public.onboarding_applications(id) ON DELETE RESTRICT,
  review_queue text NOT NULL,
  staff_review_flags text[] NOT NULL DEFAULT '{}',
  delivery_status text NOT NULL DEFAULT 'pending'
    CHECK (delivery_status IN ('pending', 'delivered', 'failed_retrying', 'dead_letter')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  last_error_sanitized text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Enable Row Level Security (ACTIVE — least-privilege, default-deny for mutations)
ALTER TABLE public.submission_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_handover_outbox ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.submission_snapshots,
  public.submission_handover_outbox
  FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON TABLE
  public.submission_snapshots,
  public.submission_handover_outbox
  FROM authenticated;

-- Applicants may read ONLY their own immutable submission snapshots; never the handover outbox.
GRANT SELECT ON TABLE public.submission_snapshots TO authenticated;

DROP POLICY IF EXISTS submission_snapshots_owner_read ON public.submission_snapshots;
CREATE POLICY submission_snapshots_owner_read ON public.submission_snapshots
  FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid());

-- Enforce immutable submission snapshots at the database layer (blocks accidental updates/deletes)
CREATE OR REPLACE FUNCTION public.prevent_submission_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'submission_snapshots rows are immutable and cannot be modified or deleted.';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prevent_submission_snapshot_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_submission_snapshots_immutable ON public.submission_snapshots;
CREATE TRIGGER trg_submission_snapshots_immutable
  BEFORE UPDATE OR DELETE ON public.submission_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_submission_snapshot_mutation();

-- Indexes for owner lookups and handover outbox processing
CREATE INDEX IF NOT EXISTS idx_submission_snapshots_owner_time
  ON public.submission_snapshots (owner_user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_submission_handover_outbox_status
  ON public.submission_handover_outbox (delivery_status, created_at ASC);

-- DBA checklist before production execution:
-- 1. Ensure public.submit_reviewed_application sets: SET search_path = pg_catalog, public;
-- 2. Perform SELECT ... FOR UPDATE on onboarding_applications row before checking revision,
--    category_confirmations, senfin_consents, idempotency_key, and inserting snapshot + outbox.
-- 3. After verifying public.broker_can_access(uuid), add staff SELECT policy on submission_snapshots:
--    CREATE POLICY submission_snapshots_staff_read ON public.submission_snapshots
--      FOR SELECT TO authenticated USING (public.broker_can_access(application_id));
