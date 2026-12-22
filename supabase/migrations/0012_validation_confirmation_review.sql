-- =============================================================================
-- Migration Draft 0012: Phase 14 Validation Engine, Snapshots & Readiness
-- STATUS: REVIEW-ONLY DRAFT — DO NOT APPLY TO PRODUCTION WITHOUT DBA SIGN-OFF
-- Non-destructive, additive, UUID-compatible, owner-scoped RLS.
-- Preserves existing onboarding_applications, application_details, and
-- category_confirmations contracts. Compatibility review required before
-- adopting any legacy validation_runs / validation_results / rule_set_versions
-- / cross_document_checks tables observed in the shared database.
-- =============================================================================

-- 1. Versioned validation rule sets (distinguishing approved vs pending rules)
CREATE TABLE IF NOT EXISTS public.senfin_validation_rule_versions (
  rule_id text NOT NULL,
  rule_version text NOT NULL,
  category_key text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('field','cross_field','cross_document','document','conditional','compliance','tax','confirmation','readiness')),
  authority text NOT NULL CHECK (authority IN ('approved_regulatory','approved_broker','technical','proposed','pending_approval')),
  lifecycle_status text NOT NULL CHECK (lifecycle_status IN ('draft','reviewed','approved','active','superseded','archived')),
  executor_method text NOT NULL,
  default_severity text NOT NULL CHECK (default_severity IN ('informational','warning','blocking','requires_staff_review','pending','system_unavailable')),
  blocks_confirmation boolean NOT NULL DEFAULT false,
  blocks_submission_readiness boolean NOT NULL DEFAULT false,
  source_reference text NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  supersedes_rule_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rule_id, rule_version)
);

-- 2. UUID-compatible validation runs
CREATE TABLE IF NOT EXISTS public.senfin_validation_runs (
  run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.onboarding_applications (id) ON DELETE CASCADE,
  trigger_event text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('full_application','incremental','category','document_event','manual_revalidation','confirmation_gate')),
  target_category_key text,
  rules_version text NOT NULL,
  validation_engine_version text NOT NULL,
  reference_data_version text NOT NULL,
  application_revision integer NOT NULL,
  status text NOT NULL CHECK (status IN ('completed','partial','unavailable')),
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_stale boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

-- 3. UUID-compatible sanitized validation results (no raw NIC/TIN/bank account values)
CREATE TABLE IF NOT EXISTS public.senfin_validation_results (
  result_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  validation_run_id uuid NOT NULL REFERENCES public.senfin_validation_runs (run_id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.onboarding_applications (id) ON DELETE CASCADE,
  rule_id text NOT NULL,
  rule_version text NOT NULL,
  rule_authority text NOT NULL,
  category_key text NOT NULL,
  scope text NOT NULL,
  root_cause_key text NOT NULL,
  field_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  document_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL CHECK (status IN ('passed','failed','warning','pending','not_applicable','requires_review','unavailable')),
  severity text NOT NULL CHECK (severity IN ('informational','warning','blocking','requires_staff_review','pending','system_unavailable')),
  blocks_category_confirmation boolean NOT NULL DEFAULT false,
  blocks_final_readiness boolean NOT NULL DEFAULT false,
  technical_reason_code text NOT NULL,
  user_message jsonb NOT NULL DEFAULT '{}'::jsonb,
  recommended_action jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolution_status text NOT NULL CHECK (resolution_status IN ('open','resolved','pending_external','superseded')),
  masked_value_hint text,
  application_revision integer NOT NULL,
  is_stale boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. History-preserving category confirmation snapshot audit extension
CREATE TABLE IF NOT EXISTS public.senfin_category_confirmation_history (
  confirmation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.onboarding_applications (id) ON DELETE CASCADE,
  category_key text NOT NULL,
  snapshot_hash text NOT NULL CHECK (snapshot_hash ~ '^[a-f0-9]{64}$'),
  snapshot_schema_version text NOT NULL,
  rules_version text NOT NULL,
  reference_data_version text NOT NULL,
  confirmed_revision integer NOT NULL,
  confirmed_by_user_id uuid NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('confirmed','invalidated','superseded')),
  invalidation_reason text,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  invalidated_at timestamptz,
  UNIQUE (application_id, idempotency_key)
);

-- 5. Enable Row Level Security — applicant read-only; mutations strictly server-side
ALTER TABLE public.senfin_validation_rule_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_validation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_validation_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_category_confirmation_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS senfin_val_rules_read ON public.senfin_validation_rule_versions;
CREATE POLICY senfin_val_rules_read ON public.senfin_validation_rule_versions
  FOR SELECT TO authenticated
  USING (lifecycle_status = 'active');

DROP POLICY IF EXISTS senfin_val_runs_owner_read ON public.senfin_validation_runs;
CREATE POLICY senfin_val_runs_owner_read ON public.senfin_validation_runs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS senfin_val_results_owner_read ON public.senfin_validation_results;
CREATE POLICY senfin_val_results_owner_read ON public.senfin_validation_results
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS senfin_cat_conf_hist_owner_read ON public.senfin_category_confirmation_history;
CREATE POLICY senfin_cat_conf_hist_owner_read ON public.senfin_category_confirmation_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.onboarding_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

-- 6. Least-privilege table grants & revokes (applicant read-only; mutations strictly server/service-role)
REVOKE ALL ON TABLE
  public.senfin_validation_rule_versions,
  public.senfin_validation_runs,
  public.senfin_validation_results,
  public.senfin_category_confirmation_history
  FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON TABLE
  public.senfin_validation_rule_versions,
  public.senfin_validation_runs,
  public.senfin_validation_results,
  public.senfin_category_confirmation_history
  FROM authenticated;

GRANT SELECT ON TABLE
  public.senfin_validation_rule_versions,
  public.senfin_validation_runs,
  public.senfin_validation_results,
  public.senfin_category_confirmation_history
  TO authenticated;

-- Immutability guard: history rows are append-only via server-side service role / RPC only.
-- Staff RBAC SELECT policies (enable after live audit of public.broker_can_access):
-- CREATE POLICY senfin_val_runs_staff_read ON public.senfin_validation_runs
--   FOR SELECT TO authenticated USING (public.broker_can_access(application_id));
-- CREATE POLICY senfin_val_results_staff_read ON public.senfin_validation_results
--   FOR SELECT TO authenticated USING (public.broker_can_access(application_id));

CREATE INDEX IF NOT EXISTS idx_senfin_val_runs_app_time
  ON public.senfin_validation_runs (application_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_senfin_val_results_run
  ON public.senfin_validation_results (validation_run_id, severity);
CREATE INDEX IF NOT EXISTS idx_senfin_cat_conf_hist_app_cat
  ON public.senfin_category_confirmation_history (application_id, category_key, confirmed_at DESC);
