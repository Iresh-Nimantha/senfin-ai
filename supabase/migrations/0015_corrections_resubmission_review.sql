-- ============================================================================
-- Senfin AI CDS Onboarding Assistant — Phase 17 Review-Only Migration Draft
-- FILE: supabase/migrations/0015_corrections_resubmission_review.sql
-- STATUS: NOT EXECUTED — REQUIRES DBA, SECURITY, & ADMIN DASHBOARD REVIEW
-- ============================================================================
-- Reconciliation Checklist (read-only audit required BEFORE applying):
--   Authoritative Tables:
--     - public.onboarding_applications (preserve status CHECK; do NOT add
--       unsupported status 'correction_required' without coordinated migration)
--     - public.application_details
--     - public.senfin_documents (preserve original submitted checksums/versions)
--     - public.senfin_extracted_fields
--     - public.extraction_jobs
--     - public.category_confirmations
--     - public.compliance_answers
--     - public.senfin_consents
--     - public.broker_application_assignments
--     - public.broker_decision_requests
--     - public.broker_messages
--     - public.broker_admin_events
--     - public.senfin_audit_events
--     - public.profiles
--   Legacy Structures to audit for compatibility (do NOT drop):
--     - public.staff_tasks, public.compliance_flags, public.validation_results,
--       public.cross_document_checks, public.submissions, public.status_history
--   Functions to audit (SECURITY DEFINER, search_path, EXECUTE grants):
--     - public.save_application_details
--     - public.submit_reviewed_application
--     - public.check_submission_confirmations
--     - public.protect_broker_status
--     - public.record_broker_decision
--     - public.broker_can_access
--     - public.broker_has_permission
--     - public.broker_owns_application
--     - public.is_submitted_document
--     - public.get_my_broker_information
-- ============================================================================

-- 1. Formal broker correction requests (ONLY authorized staff may INSERT/resolve)
CREATE TABLE IF NOT EXISTS public.correction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.onboarding_applications(id) ON DELETE CASCADE,
  original_submission_id uuid NOT NULL,
  requested_by_staff_ref uuid NOT NULL REFERENCES auth.users(id),
  applicable_broker_company_id uuid REFERENCES public.broker_companies(id),
  applicable_branch_id uuid REFERENCES public.broker_branches(id),
  request_version integer NOT NULL DEFAULT 1 CHECK (request_version >= 1),
  request_status text NOT NULL DEFAULT 'requested'
    CHECK (request_status IN (
      'requested',
      'viewed',
      'in_progress',
      'processing',
      'requires_review',
      'ready_for_resubmission',
      'resubmitted',
      'resolved',
      'reopened',
      'cancelled'
    )),
  reason_code text NOT NULL,
  applicant_visible_explanation text NOT NULL,
  due_at timestamptz,
  resolved_at timestamptz,
  resolved_by_staff_ref uuid REFERENCES auth.users(id),
  supersedes_request_id uuid REFERENCES public.correction_requests(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_correction_requests_app_status
  ON public.correction_requests (application_id, request_status, created_at DESC);

-- 2. Structured correction items (independent resolution per item)
CREATE TABLE IF NOT EXISTS public.correction_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correction_request_id uuid NOT NULL REFERENCES public.correction_requests(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.onboarding_applications(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN (
    'field_update',
    'document_replacement',
    'additional_document',
    'missing_information',
    'clarification',
    'compliance_follow_up',
    'tax_information_update',
    'confirmation_required'
  )),
  category_key text NOT NULL,
  affected_field_keys text[] NOT NULL DEFAULT '{}'::text[],
  affected_document_types text[] NOT NULL DEFAULT '{}'::text[],
  affected_document_refs uuid[] NOT NULL DEFAULT '{}'::uuid[],
  required_action text NOT NULL,
  applicant_visible_reason text NOT NULL,
  evidence_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  dependency_references text[] NOT NULL DEFAULT '{}'::text[],
  required_state text NOT NULL DEFAULT 'required'
    CHECK (required_state IN ('required', 'conditional', 'optional')),
  item_status text NOT NULL DEFAULT 'requested'
    CHECK (item_status IN (
      'requested',
      'viewed',
      'in_progress',
      'processing',
      'requires_review',
      'ready_for_resubmission',
      'resubmitted',
      'resolved',
      'reopened',
      'cancelled'
    )),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_correction_items_request
  ON public.correction_request_items (correction_request_id, item_status);

-- 3. Isolated correction working revisions (never mutates original submitted snapshot)
CREATE TABLE IF NOT EXISTS public.correction_working_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.onboarding_applications(id) ON DELETE CASCADE,
  original_submission_id uuid NOT NULL,
  correction_request_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  working_revision_number integer NOT NULL DEFAULT 1 CHECK (working_revision_number >= 1),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'resubmitted', 'superseded', 'abandoned')),
  proposed_field_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  replacement_document_versions jsonb NOT NULL DEFAULT '{}'::jsonb,
  additional_document_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  clarification_message_refs uuid[] NOT NULL DEFAULT '{}'::uuid[],
  updated_by_user_id uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_working_revision_per_app
  ON public.correction_working_revisions (application_id)
  WHERE status = 'active';

-- 4. Applicant-side item resolutions bound to working revision & resubmission
CREATE TABLE IF NOT EXISTS public.correction_item_resolutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correction_item_id uuid NOT NULL REFERENCES public.correction_request_items(id) ON DELETE CASCADE,
  working_revision_id uuid NOT NULL REFERENCES public.correction_working_revisions(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.onboarding_applications(id) ON DELETE CASCADE,
  resolution_kind text NOT NULL CHECK (resolution_kind IN (
    'field_updated',
    'document_replaced',
    'additional_document_added',
    'information_provided',
    'clarification_sent',
    'category_reconfirmed'
  )),
  changed_field_keys text[] NOT NULL DEFAULT '{}'::text[],
  document_version_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  clarification_message_id uuid,
  submitted_in_submission_id uuid,
  staff_accepted boolean NOT NULL DEFAULT false,
  staff_accepted_by uuid REFERENCES auth.users(id),
  staff_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Append-only correction request audit events
CREATE TABLE IF NOT EXISTS public.correction_request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correction_request_id uuid REFERENCES public.correction_requests(id) ON DELETE SET NULL,
  application_id uuid NOT NULL REFERENCES public.onboarding_applications(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id),
  actor_role text NOT NULL CHECK (actor_role IN ('applicant', 'staff', 'system')),
  event_type text NOT NULL,
  sanitized_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_correction_events_app_created
  ON public.correction_request_events (application_id, created_at DESC);

-- 6. Proposed additive version-history columns on submission snapshots (audit live table first)
-- ALTER TABLE public.senfin_submission_snapshots
--   ADD COLUMN IF NOT EXISTS parent_submission_id uuid REFERENCES public.senfin_submission_snapshots(id),
--   ADD COLUMN IF NOT EXISTS correction_request_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
--   ADD COLUMN IF NOT EXISTS working_revision_id uuid REFERENCES public.correction_working_revisions(id);

-- 7. Enable Row Level Security (ACTIVE — least-privilege, default-deny for mutations)
ALTER TABLE public.correction_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_working_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_item_resolutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_request_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.correction_requests,
  public.correction_request_items,
  public.correction_working_revisions,
  public.correction_item_resolutions,
  public.correction_request_events
  FROM PUBLIC, anon;

-- All mutations go strictly through authorized server-side services / SECURITY DEFINER RPCs
-- that enforce CorrectionScopePolicy and staff RBAC (never direct client INSERT/UPDATE/DELETE).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON TABLE
  public.correction_requests,
  public.correction_request_items,
  public.correction_working_revisions,
  public.correction_item_resolutions,
  public.correction_request_events
  FROM authenticated;

GRANT SELECT ON TABLE
  public.correction_requests,
  public.correction_request_items,
  public.correction_working_revisions,
  public.correction_item_resolutions,
  public.correction_request_events
  TO authenticated;

-- Applicant ownership SELECT policies (cross-user isolated)
DROP POLICY IF EXISTS correction_requests_owner_read ON public.correction_requests;
CREATE POLICY correction_requests_owner_read ON public.correction_requests
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS correction_items_owner_read ON public.correction_request_items;
CREATE POLICY correction_items_owner_read ON public.correction_request_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS correction_working_revisions_owner_read ON public.correction_working_revisions;
CREATE POLICY correction_working_revisions_owner_read ON public.correction_working_revisions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS correction_item_resolutions_owner_read ON public.correction_item_resolutions;
CREATE POLICY correction_item_resolutions_owner_read ON public.correction_item_resolutions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS correction_request_events_owner_read ON public.correction_request_events;
CREATE POLICY correction_request_events_owner_read ON public.correction_request_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

-- Enforce append-only audit trail for correction_request_events
CREATE OR REPLACE FUNCTION public.prevent_correction_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'correction_request_events rows are append-only.';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prevent_correction_event_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_correction_events_append_only ON public.correction_request_events;
CREATE TRIGGER trg_correction_events_append_only
  BEFORE UPDATE OR DELETE ON public.correction_request_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_correction_event_mutation();

-- Staff RBAC & Realtime checklist (enable ONLY after live RPC & admin_profiles audit):
--   - Staff SELECT/INSERT/UPDATE correction_requests & items ONLY when active
--     admin_profiles + broker_has_permission('corrections.manage') + broker_can_access(app_id).
--   - Original submitted snapshots remain immutable; resubmission creates a NEW
--     row referencing parent_submission_id inside ONE atomic database transaction.
--   - Add correction_requests (filtered by RLS) to supabase_realtime ONLY after audit.
