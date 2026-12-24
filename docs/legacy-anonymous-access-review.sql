-- REVIEW ONLY. Not a migration. Do not apply before confirming legacy consumer dependencies.
-- Save the current ACLs and validate service-role and authenticated access in staging first.
-- Direct anon privileges only. PUBLIC, inherited roles, views, functions and authenticated grants
-- need separate review. This does not establish tenant isolation.
begin;
set local lock_timeout='2s';
select relname,relacl from pg_class where relnamespace='public'::regnamespace
  and relname in ('alembic_version','applicants','applications','audit_events','chat_conversations','chat_messages','chat_preferences','compliance_flags','consents','conversation_steps','cross_document_checks','document_processing_runs','documents','extracted_fields','extraction_cache','field_values','prompt_versions','rule_set_versions','staff_tasks','staff_users','status_history','submissions','validation_results','validation_runs');
revoke all privileges on table
  public.alembic_version,
  public.applicants,
  public.applications,
  public.audit_events,
  public.chat_conversations,
  public.chat_messages,
  public.chat_preferences,
  public.compliance_flags,
  public.consents,
  public.conversation_steps,
  public.cross_document_checks,
  public.document_processing_runs,
  public.documents,
  public.extracted_fields,
  public.extraction_cache,
  public.field_values,
  public.prompt_versions,
  public.rule_set_versions,
  public.staff_tasks,
  public.staff_users,
  public.status_history,
  public.submissions,
  public.validation_results,
  public.validation_runs
from anon;
select tablename,rowsecurity,has_table_privilege('anon','public.'||quote_ident(tablename),'SELECT') as still_readable
from pg_tables where schemaname='public' and tablename in ('alembic_version','applicants','applications','audit_events','chat_conversations','chat_messages','chat_preferences','compliance_flags','consents','conversation_steps','cross_document_checks','document_processing_runs','documents','extracted_fields','extraction_cache','field_values','prompt_versions','rule_set_versions','staff_tasks','staff_users','status_history','submissions','validation_results','validation_runs');
-- Leave this script as a dry run. Obtain owner approval for a separate deployment.
rollback;
