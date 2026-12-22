-- ==============================================================================
-- Migration 0002: Security Remediation (REVIEW ONLY — TEST ON STAGING FIRST)
--
-- Preconditions:
--   1. Export full logical backup + grant snapshot (pg_dump --schema-only).
--   2. Run supabase/inspection/00_readonly_audit.sql and verify Admin Dashboard
--      does not rely on anon TRUNCATE/TRIGGER/REFERENCES or unauthenticated reads.
--   3. Execute in staging and verify both Applicant App & Admin Dashboard flows.
--
-- Recovery: Re-grant only explicitly documented privileges if a verified
-- dependency fails in staging. Never re-grant TRUNCATE to anon/authenticated.
-- ==============================================================================

BEGIN;

-- 1. Revoke dangerous TRUNCATE, TRIGGER, REFERENCES from anon & authenticated
--    across every existing table in the public schema.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.%I FROM anon, authenticated;', r.tablename);
  END LOOP;
END $$;

-- 2. Revoke all anonymous mutation privileges on known applicant/admin/legacy tables.
DO $$
DECLARE
  v_tbl text;
  v_protected text[] := ARRAY[
    'profiles', 'onboarding_applications', 'application_details',
    'senfin_documents', 'senfin_extracted_fields', 'extraction_jobs',
    'assistant_messages', 'category_confirmations', 'compliance_answers',
    'senfin_consents', 'senfin_audit_events', 'broker_application_assignments',
    'broker_messages', 'broker_decision_requests',
    'admin_profiles', 'admin_roles', 'admin_permissions',
    'admin_user_roles', 'admin_role_permissions',
    -- Candidate legacy tables (locked to non-anon until deprecation review completes)
    'applicants', 'applications', 'documents', 'extracted_fields',
    'chat_messages', 'conversations'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_protected LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON TABLE public.%I FROM anon;', v_tbl);
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
    END IF;
  END LOOP;
END $$;

-- 3. Default-deny note for legacy tables:
--    With RLS enabled and no anon/applicant policies, direct client access is blocked
--    while service_role and authorized Admin Dashboard queries remain intact.
--    Review existing policies on every table listed in 00_readonly_audit.sql BEFORE
--    enabling FORCE ROW LEVEL SECURITY.

-- 4. Guardrail helper: verifies caller holds an active admin_profiles record
--    (REVIEW against live admin_profiles schema before deploying).
CREATE OR REPLACE FUNCTION public.senfin_is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    WHERE ap.id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.senfin_is_active_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.senfin_is_active_staff() TO authenticated;

-- 5. Example ownership policies (UNCOMMENT ONLY AFTER verifying exact column names
--    in 00_readonly_audit.sql to avoid policy conflicts with Admin Dashboard):
--
-- CREATE POLICY profiles_select_own ON public.profiles
--   FOR SELECT TO authenticated
--   USING (id = auth.uid() OR public.senfin_is_active_staff());
--
-- CREATE POLICY onboarding_apps_select_own ON public.onboarding_applications
--   FOR SELECT TO authenticated
--   USING (user_id = auth.uid() OR public.senfin_is_active_staff());
--
-- CREATE POLICY onboarding_apps_prevent_self_status_escalation ON public.onboarding_applications
--   FOR UPDATE TO authenticated
--   USING (user_id = auth.uid() AND status IN ('draft', 'in_progress', 'ready_for_review'))
--   WITH CHECK (user_id = auth.uid() AND status IN ('draft', 'in_progress', 'ready_for_review'));
--
-- CREATE POLICY admin_tables_staff_only ON public.admin_roles
--   FOR SELECT TO authenticated
--   USING (public.senfin_is_active_staff());

COMMIT;
