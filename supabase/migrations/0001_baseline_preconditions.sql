-- ==============================================================================
-- Migration 0001: Existing Schema Baseline & Preconditions (REVIEW ONLY)
-- Do NOT run blindly in production. Run 00_readonly_audit.sql first and confirm
-- baseline against staging clone before recording migration history.
-- ==============================================================================

DO $$
DECLARE
  v_missing text[] := ARRAY[]::text[];
  v_tbl text;
  v_expected text[] := ARRAY[
    'profiles',
    'onboarding_applications',
    'application_details',
    'senfin_documents',
    'senfin_extracted_fields',
    'extraction_jobs',
    'assistant_messages',
    'category_confirmations',
    'compliance_answers',
    'senfin_consents',
    'senfin_audit_events',
    'broker_companies',
    'broker_branches',
    'investment_advisers',
    'broker_application_assignments',
    'broker_messages',
    'broker_decision_requests',
    'admin_profiles',
    'admin_roles',
    'admin_permissions',
    'admin_user_roles',
    'admin_role_permissions'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_expected LOOP
    IF to_regclass('public.' || v_tbl) IS NULL THEN
      v_missing := array_append(v_missing, v_tbl);
    END IF;
  END LOOP;

  IF array_length(v_missing, 1) IS NOT NULL THEN
    RAISE NOTICE 'Authoritative tables missing or renamed (review before proceeding): %', v_missing;
  ELSE
    RAISE NOTICE 'All 22 expected authoritative tables verified in public schema.';
  END IF;
END $$;

-- Recovery note: Read-only baseline check; no schema mutations performed.
