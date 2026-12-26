-- Staging permissions for the current Senfin schema.
-- Authenticated RPCs remain available for owner checks and staff authorization.
REVOKE ALL ON TABLE
  public.application_details,
  public.category_confirmations,
  public.compliance_answers,
  public.extraction_jobs,
  public.knowledge_chunks,
  public.knowledge_sources,
  public.knowledge_versions,
  public.onboarding_applications,
  public.profiles,
  public.senfin_audit_events,
  public.senfin_consents,
  public.senfin_documents,
  public.senfin_extracted_fields
FROM PUBLIC, anon;

REVOKE ALL ON TABLE
  public.admin_permissions, public.admin_profiles, public.admin_role_permissions,
  public.admin_roles, public.admin_user_roles, public.knowledge_ingestion_jobs,
  public.senfin_dashboard_controls
FROM authenticated;

REVOKE DELETE ON TABLE public.compliance_answers, public.onboarding_applications,
  public.profiles, public.senfin_consents FROM authenticated;
REVOKE INSERT ON TABLE public.profiles, public.senfin_extracted_fields FROM authenticated;
REVOKE DELETE ON TABLE public.senfin_extracted_fields FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.extraction_jobs, public.senfin_audit_events
FROM authenticated;

REVOKE EXECUTE ON FUNCTION
  public.broker_can_access(uuid, text),
  public.broker_has_permission(text),
  public.broker_owns_application(uuid)
FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.check_submission_confirmations()
FROM PUBLIC, anon, authenticated;
