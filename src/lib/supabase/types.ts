import type { DatabaseOnboardingStage } from '@/src/lib/validation/schemas';

/**
 * All 22 authoritative existing public tables shared with the Senfin CDS Admin Dashboard.
 * Do NOT duplicate, rename, drop, or recreate these tables.
 */
export const AUTHORITATIVE_TABLES = [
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
  'admin_role_permissions',
] as const;

export type AuthoritativeTableName = (typeof AUTHORITATIVE_TABLES)[number];

/**
 * Proposed additive tables defined in Phase 02 review migrations.
 * Not yet created in production Supabase.
 */
export const PLANNED_ADDITIVE_TABLES = [
  'senfin_conversations',
  'senfin_conversation_summaries',
  'senfin_memory_items',
  'knowledge_sources',
  'knowledge_versions',
  'knowledge_chunks',
  'knowledge_ingestion_jobs',
  'registration_field_registry',
  'senfin_notifications',
] as const;

/**
 * Candidate legacy tables requiring read-only audit and deprecation review.
 */
export const CANDIDATE_LEGACY_TABLES = [
  'applicants',
  'applications',
  'documents',
  'extracted_fields',
  'chat_messages',
  'conversations',
] as const;

export const APPLICATION_STATUSES = [
  'draft',
  'in_progress',
  'ready_for_review',
  'submitted',
  'under_review',
  'approved',
  'rejected',
  'withdrawn',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICANT_EDITABLE_STATUSES: readonly ApplicationStatus[] = [
  'draft',
  'in_progress',
  'ready_for_review',
];

export const PROTECTED_SUBMITTED_STATUSES: readonly ApplicationStatus[] = [
  'submitted',
  'under_review',
  'approved',
  'rejected',
  'withdrawn',
];

export type IdentityVerificationStatus =
  | 'unverified'
  | 'phone_verified'
  | 'pending_review'
  | 'verified'
  | 'rejected';

export type PhoneVerificationMethod =
  | 'supabase_phone_otp'
  | 'linked_google_phone_otp'
  | 'staff_manual_check';

/**
 * Live public.profiles columns confirmed via database inspection:
 * id, full_name, phone_e164, phone_verified_at, preferred_language, created_at, updated_at.
 * email and avatar_url do NOT exist on public.profiles — read them from auth.users.
 */
export interface ProfileRecord {
  id: string; // references auth.users.id
  full_name: string | null;
  phone_e164?: string | null;
  phone_verified_at?: string | null;
  preferred_language: 'en' | 'si' | 'ta' | null;
  created_at: string;
  updated_at: string | null;
  // Optional compatibility fields for pure/legacy helpers (NOT columns in public.profiles)
  oauth_display_name?: string | null;
  confirmed_legal_name?: string | null;
  email?: string | null;
  phone?: string | null;
  entered_phone_number?: string | null;
  verified_phone_number?: string | null;
  phone_verification_method?: PhoneVerificationMethod | null;
  identity_verification_status?: IdentityVerificationStatus;
}

export interface OnboardingApplicationRecord {
  id: string;
  user_id: string; // references auth.users.id
  stage: DatabaseOnboardingStage; // STRICT: verify | complete | review
  current_stage?: DatabaseOnboardingStage;
  reference_code?: string | null;
  status: ApplicationStatus;
  created_at: string;
  updated_at: string;
}

export interface ApplicationDetailsRecord {
  id: string;
  application_id: string; // references onboarding_applications.id
  answers: Record<string, unknown>;
  revision: number;
  updated_at: string;
}

export interface SenfinDocumentRecord {
  id: string;
  application_id: string;
  document_type: string;
  storage_path: string;
  mime_type: string | null;
  document_revision?: number;
  file_sha256?: string | null;
  verified_mime_type?: string | null;
  signature_verified?: boolean;
  authoritative_bucket?: 'cds-documents-private' | 'cds-private-documents' | null;
  uploaded_at: string;
}

export type ExtractionMethod =
  | 'ocr'
  | 'groq_vision'
  | 'groq_text'
  | 'native_pdf_text'
  | 'manual_entry';

export interface SenfinExtractedFieldRecord {
  id: string;
  application_id: string;
  document_id: string | null;
  field_key: string;
  raw_value?: string | null;
  normalized_value: string | null;
  suggested_value?: string | null;
  confidence: number | null;
  source: string;
  extraction_method?: ExtractionMethod | null;
  page_ref?: number | null;
  evidence_ref?: string | null;
  engine_version?: string | null;
  model_version?: string | null;
  validation_status?: 'pending' | 'valid' | 'invalid' | 'conflict' | 'needs_review';
  applicant_correction?: string | null;
  is_conflicting?: boolean;
  confirmed: boolean;
  confirmed_at: string | null;
}

export interface ExtractionJobRecord {
  id: string;
  application_id: string;
  document_id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  provider: string;
  idempotency_key?: string | null;
  attempt_number?: number;
  extraction_method?: Exclude<ExtractionMethod, 'manual_entry'> | null;
  engine_version?: string | null;
  model_version?: string | null;
  last_error?: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface AssistantMessageRecord {
  id: string;
  application_id: string | null;
  user_id: string | null;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  parts?: Array<Record<string, unknown>>;
  tool_references?: Array<Record<string, unknown>>;
  created_at: string;
}

export interface CategoryConfirmationRecord {
  id: string;
  application_id: string;
  category_key: string;
  confirmed: boolean;
  confirmed_at: string | null;
}

export interface ComplianceAnswerRecord {
  id: string;
  application_id: string;
  question_key: string;
  answer_value: unknown;
  confirmed_by_user: boolean;
  updated_at: string;
}

export interface SenfinConsentRecord {
  id: string;
  application_id: string;
  consent_key: string;
  accepted: boolean;
  accepted_at: string | null;
}

export interface SenfinAuditEventRecord {
  id: string;
  application_id: string | null;
  actor_id: string | null;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface BrokerCompanyRecord {
  id: string;
  name: string;
  code: string | null;
  active: boolean;
}

export interface BrokerBranchRecord {
  id: string;
  broker_company_id: string;
  name: string;
  city: string | null;
}

export interface InvestmentAdviserRecord {
  id: string;
  broker_branch_id: string | null;
  full_name: string;
  license_reference: string | null;
  active: boolean;
}

export interface BrokerApplicationAssignmentRecord {
  id: string;
  application_id: string;
  broker_company_id: string;
  broker_branch_id: string | null;
  investment_adviser_id: string | null;
  assigned_at: string;
}

export interface BrokerMessageRecord {
  id: string;
  application_id: string;
  sender_role: string;
  body: string;
  created_at: string;
}

export interface BrokerDecisionRequestRecord {
  id: string;
  application_id: string;
  request_type: string;
  status: string;
  created_at: string;
}

export interface AdminProfileRecord {
  id: string;
  email: string | null;
  full_name: string | null;
  active?: boolean;
}

export interface AdminRoleRecord {
  id: string;
  name: string;
  description: string | null;
}

export interface AdminPermissionRecord {
  id: string;
  permission_key: string;
  description: string | null;
}

export interface AdminUserRoleRecord {
  user_id: string;
  role_id: string;
}

export interface AdminRolePermissionRecord {
  role_id: string;
  permission_id: string;
}

export interface SenfinConversationRecord {
  id: string;
  user_id: string;
  application_id: string | null;
  title: string;
  category: 'general' | 'onboarding' | 'documents' | 'broker' | 'support';
  is_archived: boolean;
  archived_at: string | null;
  deleted_at: string | null;
  last_message_at: string;
  created_at: string;
  updated_at: string;
}

export interface SenfinMemoryItemRecord {
  id: string;
  user_id: string;
  memory_type:
    | 'preferred_language'
    | 'communication_preference'
    | 'prior_question'
    | 'task_continuity'
    | 'approved_preference'
    | 'conversation_summary';
  memory_key: string;
  content: string;
  source_reference: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
  is_active: boolean;
}
