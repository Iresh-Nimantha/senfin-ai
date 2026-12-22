# Database Entity-Relationship Overview

```mermaid
erDiagram
  AUTH_USERS ||--|| profiles : "id = auth.users.id"
  AUTH_USERS ||--o{ onboarding_applications : "user_id"
  AUTH_USERS ||--o{ senfin_conversations : "user_id (planned)"
  AUTH_USERS ||--o{ senfin_memory_items : "user_id (planned)"
  AUTH_USERS ||--o{ senfin_notifications : "user_id (planned)"

  onboarding_applications ||--|| application_details : "application_id (+ revision)"
  onboarding_applications ||--o{ senfin_documents : "application_id"
  onboarding_applications ||--o{ senfin_extracted_fields : "application_id"
  onboarding_applications ||--o{ extraction_jobs : "application_id"
  onboarding_applications ||--o{ category_confirmations : "application_id"
  onboarding_applications ||--o{ compliance_answers : "application_id"
  onboarding_applications ||--o{ senfin_consents : "application_id"
  onboarding_applications ||--o{ senfin_audit_events : "application_id"
  onboarding_applications ||--o{ broker_application_assignments : "application_id"
  onboarding_applications ||--o{ broker_messages : "application_id"
  onboarding_applications ||--o{ broker_decision_requests : "application_id"

  senfin_documents ||--o{ extraction_jobs : "document_id"
  senfin_documents ||--o{ senfin_extracted_fields : "document_id"

  senfin_conversations ||--o{ assistant_messages : "conversation_id"
  senfin_conversations ||--o{ senfin_conversation_summaries : "conversation_id"

  broker_companies ||--o{ broker_branches : "broker_company_id"
  broker_branches ||--o{ investment_advisers : "broker_branch_id"
  broker_companies ||--o{ broker_application_assignments : "broker_company_id"
  broker_branches ||--o{ broker_application_assignments : "broker_branch_id"
  investment_advisers ||--o{ broker_application_assignments : "investment_adviser_id"

  admin_profiles ||--o{ admin_user_roles : "user_id"
  admin_roles ||--o{ admin_user_roles : "role_id"
  admin_roles ||--o{ admin_role_permissions : "role_id"
  admin_permissions ||--o{ admin_role_permissions : "permission_id"

  knowledge_sources ||--o{ knowledge_versions : "source_id"
  knowledge_versions ||--o{ knowledge_chunks : "version_id"
  knowledge_versions ||--o{ knowledge_ingestion_jobs : "version_id"
```

Note: Exact foreign key constraint names and column types on pre-existing tables must be confirmed by running `supabase/inspection/00_readonly_audit.sql`.
