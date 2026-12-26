-- Legacy tables have Clerk identities. Limit direct access to trusted backend roles.
-- Run as the table owner. Abort if the legacy inventory or its policies changed.
DO $legacy$
DECLARE
  target text;
  targets text[] := ARRAY[
    'alembic_version',
    'applicants',
    'applications',
    'audit_events',
    'chat_conversations',
    'chat_messages',
    'chat_preferences',
    'compliance_flags',
    'consents',
    'conversation_steps',
    'cross_document_checks',
    'document_processing_runs',
    'documents',
    'extracted_fields',
    'extraction_cache',
    'field_values',
    'prompt_versions',
    'rule_set_versions',
    'staff_tasks',
    'staff_users',
    'status_history',
    'submissions',
    'validation_results',
    'validation_runs'
  ];
BEGIN
  FOREACH target IN ARRAY targets LOOP
    IF to_regclass(format('public.%I', target)) IS NULL OR EXISTS (
      SELECT 1 FROM pg_policy WHERE polrelid = to_regclass(format('public.%I', target))
    ) THEN
      RAISE EXCEPTION 'Review legacy table % before applying this migration', target;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);
    EXECUTE format('CREATE POLICY legacy_backend_only ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)', target);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', target);
  END LOOP;
END
$legacy$;
