-- =============================================================================
-- Migration Draft 0011: Phase 12 Reconciliation, Conflicts & Reference Metadata
-- STATUS: REVIEW-ONLY DRAFT — DO NOT APPLY TO PRODUCTION WITHOUT DBA SIGN-OFF
-- Non-destructive, additive, owner-scoped RLS, compatible with Admin Dashboard.
-- =============================================================================

-- 1. Version-approved Sri Lankan bank & branch reference directories
CREATE TABLE IF NOT EXISTS public.senfin_bank_references (
  bank_id text PRIMARY KEY,
  bank_code text NOT NULL UNIQUE,
  official_name text NOT NULL,
  aliases jsonb NOT NULL DEFAULT '[]'::jsonb,
  account_length_min integer,
  account_length_max integer,
  approval_status text NOT NULL CHECK (approval_status IN ('approved', 'pending_approval')),
  source_citation text NOT NULL,
  registry_version text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.senfin_bank_branch_references (
  branch_id text PRIMARY KEY,
  bank_id text NOT NULL REFERENCES public.senfin_bank_references (bank_id) ON DELETE RESTRICT,
  branch_code text NOT NULL,
  official_name text NOT NULL,
  aliases jsonb NOT NULL DEFAULT '[]'::jsonb,
  district text,
  approval_status text NOT NULL CHECK (approval_status IN ('approved', 'pending_approval')),
  source_citation text NOT NULL,
  registry_version text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bank_id, branch_code)
);

-- 2. Structured cross-document reconciliation conflicts & immutable history
CREATE TABLE IF NOT EXISTS public.senfin_field_conflicts (
  conflict_id text PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES public.onboarding_applications (id) ON DELETE CASCADE,
  field_key text NOT NULL,
  category_key text NOT NULL,
  conflict_type text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('informational', 'warning', 'blocking', 'requires_staff_review')),
  resolution_status text NOT NULL CHECK (
    resolution_status IN (
      'unresolved',
      'resolved_by_applicant',
      'resolved_by_document_replacement',
      'resolved_by_staff',
      'superseded'
    )
  ),
  explanation jsonb NOT NULL DEFAULT '{}'::jsonb,
  masked_candidates jsonb NOT NULL DEFAULT '[]'::jsonb,
  safe_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  detected_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by_user_id uuid,
  resolved_by_role text CHECK (resolved_by_role IN ('applicant', 'staff')),
  resolution_note text,
  revision integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.senfin_conflict_history (
  history_id text PRIMARY KEY,
  conflict_id text NOT NULL REFERENCES public.senfin_field_conflicts (conflict_id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.onboarding_applications (id) ON DELETE CASCADE,
  field_key text NOT NULL,
  previous_status text NOT NULL,
  new_status text NOT NULL,
  actor_user_id uuid NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('applicant', 'staff')),
  reason text NOT NULL,
  rule_version text NOT NULL,
  revision integer NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Field provenance snapshots (derived metadata & source tracking — no raw doc bytes)
CREATE TABLE IF NOT EXISTS public.senfin_field_provenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.onboarding_applications (id) ON DELETE CASCADE,
  field_key text NOT NULL,
  origin text NOT NULL,
  source_document_id uuid,
  source_document_version integer,
  source_page integer,
  extraction_method text,
  derivation_rule text,
  derived_from_field_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  reference_registry_version text,
  rule_version text NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('applicant', 'system', 'staff')),
  confirmed_at timestamptz,
  revision integer NOT NULL DEFAULT 1,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Enable Row Level Security — applicant read-only; mutations strictly server-side
ALTER TABLE public.senfin_bank_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_bank_branch_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_field_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_conflict_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_field_provenance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS senfin_bank_ref_read ON public.senfin_bank_references;
CREATE POLICY senfin_bank_ref_read ON public.senfin_bank_references
  FOR SELECT TO authenticated
  USING (approval_status = 'approved');

DROP POLICY IF EXISTS senfin_branch_ref_read ON public.senfin_bank_branch_references;
CREATE POLICY senfin_branch_ref_read ON public.senfin_bank_branch_references
  FOR SELECT TO authenticated
  USING (approval_status = 'approved');

DROP POLICY IF EXISTS senfin_conflicts_owner_read ON public.senfin_field_conflicts;
CREATE POLICY senfin_conflicts_owner_read ON public.senfin_field_conflicts
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS senfin_conflict_history_owner_read ON public.senfin_conflict_history;
CREATE POLICY senfin_conflict_history_owner_read ON public.senfin_conflict_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS senfin_provenance_owner_read ON public.senfin_field_provenance;
CREATE POLICY senfin_provenance_owner_read ON public.senfin_field_provenance
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

-- 5. Least-privilege table grants & revokes (applicant read-only; mutations strictly server/service-role)
REVOKE ALL ON TABLE
  public.senfin_bank_references,
  public.senfin_bank_branch_references,
  public.senfin_field_conflicts,
  public.senfin_conflict_history,
  public.senfin_field_provenance
  FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON TABLE
  public.senfin_bank_references,
  public.senfin_bank_branch_references,
  public.senfin_field_conflicts,
  public.senfin_conflict_history,
  public.senfin_field_provenance
  FROM authenticated;

GRANT SELECT ON TABLE
  public.senfin_bank_references,
  public.senfin_bank_branch_references,
  public.senfin_field_conflicts,
  public.senfin_conflict_history,
  public.senfin_field_provenance
  TO authenticated;

-- Note: Staff RBAC SELECT policies require live verification of public.broker_can_access(uuid)
-- and public.admin_profiles before uncommenting/enabling:
-- DROP POLICY IF EXISTS senfin_conflicts_staff_read ON public.senfin_field_conflicts;
-- CREATE POLICY senfin_conflicts_staff_read ON public.senfin_field_conflicts
--   FOR SELECT TO authenticated
--   USING (public.broker_can_access(application_id));

-- Explicit indexes for owner-scoped reconciliation reads
CREATE INDEX IF NOT EXISTS idx_senfin_field_conflicts_app
  ON public.senfin_field_conflicts (application_id, resolution_status);
CREATE INDEX IF NOT EXISTS idx_senfin_conflict_history_conflict
  ON public.senfin_conflict_history (conflict_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_senfin_field_provenance_app_field
  ON public.senfin_field_provenance (application_id, field_key, revision DESC);
