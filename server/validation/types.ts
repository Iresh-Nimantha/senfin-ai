import type { FieldCategory, FieldSensitivity } from '../../src/lib/onboarding/field-registry';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import type { ApplicationStatus } from '../../src/lib/supabase/types';
import type { DatabaseOnboardingStage as DbStage } from '../../src/lib/validation/schemas';
import type { FieldOriginType } from '../reconciliation/types';

export const VALIDATION_ENGINE_VERSION = '2026.14.1';
export const VALIDATION_RULESET_VERSION = '2026.14.1-rules';
export const CONFIRMATION_SNAPSHOT_SCHEMA_VERSION = '1.0.0';

export type LocalizedText = Record<SupportedLocale, string>;

export type ValidationRuleAuthority =
  | 'approved_regulatory'
  | 'approved_broker'
  | 'technical'
  | 'proposed'
  | 'pending_approval';

export type ValidationRuleLifecycleStatus =
  | 'draft'
  | 'reviewed'
  | 'approved'
  | 'active'
  | 'superseded'
  | 'archived';

export type ValidationRuleScope =
  | 'field'
  | 'cross_field'
  | 'cross_document'
  | 'document'
  | 'conditional'
  | 'compliance'
  | 'tax'
  | 'confirmation'
  | 'readiness';

export type ValidationOutcomeStatus =
  | 'passed'
  | 'failed'
  | 'warning'
  | 'pending'
  | 'not_applicable'
  | 'requires_review'
  | 'unavailable';

export type ValidationSeverity =
  | 'informational'
  | 'warning'
  | 'blocking'
  | 'requires_staff_review'
  | 'pending'
  | 'system_unavailable';

export type ValidationRunScope =
  | 'full_application'
  | 'incremental'
  | 'category'
  | 'document_event'
  | 'manual_revalidation'
  | 'confirmation_gate';

export type ValidationActionType =
  | 'update_field'
  | 'confirm_suggested_value'
  | 'resolve_conflict'
  | 'upload_document'
  | 'replace_document'
  | 'verify_mobile_otp'
  | 'answer_compliance_question'
  | 'review_tax_information'
  | 'confirm_category'
  | 'wait_for_processing'
  | 'request_staff_review'
  | 'retry_validation';

export type ValidationExecutorMethod =
  | 'field_required_confirmed'
  | 'field_identifier_string'
  | 'field_email_format'
  | 'field_phone_verified_otp'
  | 'field_date_iso'
  | 'field_nic_format'
  | 'field_bank_reference_check'
  | 'field_bank_branch_membership'
  | 'field_explicit_compliance_answer'
  | 'cross_field_correspondence_address'
  | 'cross_field_employment_details'
  | 'cross_field_nic_dob_consistency'
  | 'cross_field_pep_details'
  | 'cross_field_foreign_tax_jurisdiction'
  | 'cross_document_nic_front_back'
  | 'cross_document_name_alignment'
  | 'cross_document_address_alignment'
  | 'cross_document_bank_holder_alignment'
  | 'cross_document_processing_state'
  | 'document_required_presence'
  | 'document_quality_state'
  | 'tax_tin_pending_official_rule'
  | 'tax_tin_no_nic_inference'
  | 'compliance_no_default_policy'
  | 'compliance_legal_text_status'
  | 'confirmation_category_integrity'
  | 'confirmation_no_auto_consent';

export interface ValidationRuleDefinition {
  ruleId: string;
  ruleVersion: string;
  categoryKey: FieldCategory | 'documents' | 'application';
  scope: ValidationRuleScope;
  authority: ValidationRuleAuthority;
  lifecycleStatus: ValidationRuleLifecycleStatus;
  executorMethod: ValidationExecutorMethod;
  defaultSeverity: ValidationSeverity;
  blocksConfirmation: boolean;
  blocksSubmissionReadiness: boolean;
  targetFieldKeys: string[];
  requiredDocumentTypes: string[];
  dependsOnFieldKeys: string[];
  dependsOnRuleIds: string[];
  sourceReference: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  supersedesRuleId: string | null;
  title: LocalizedText;
  description: LocalizedText;
  resolutionGuidance: LocalizedText;
  recommendedActionType: ValidationActionType;
}

export interface ValidationEvidenceRef {
  documentId?: string | null;
  documentType?: string | null;
  documentVersion?: number | null;
  sourcePage?: number | null;
  origin?: FieldOriginType | null;
  referenceRegistryVersion?: string | null;
}

export interface ValidationResultRecord {
  resultId: string;
  validationRunId: string;
  applicationId: string;
  ruleId: string;
  ruleVersion: string;
  ruleAuthority: ValidationRuleAuthority;
  categoryKey: FieldCategory | 'documents' | 'application';
  scope: ValidationRuleScope;
  rootCauseKey: string;
  fieldKeys: string[];
  documentIds: string[];
  status: ValidationOutcomeStatus;
  severity: ValidationSeverity;
  blocksCategoryConfirmation: boolean;
  blocksFinalReadiness: boolean;
  userMessage: LocalizedText;
  technicalReasonCode: string;
  evidenceRefs: ValidationEvidenceRef[];
  recommendedAction: {
    actionType: ValidationActionType;
    targetFieldKey?: string | null;
    targetCategoryKey?: FieldCategory | null;
    targetDocumentType?: string | null;
    requiresExplicitConfirmation: boolean;
    label: LocalizedText;
  };
  resolutionStatus: 'open' | 'resolved' | 'pending_external' | 'superseded';
  sensitivity: FieldSensitivity;
  maskedValueHint?: string | null;
  applicationRevision: number;
  createdAt: string;
  isStale: boolean;
}

export interface ValidationSummaryCounts {
  totalRulesEvaluated: number;
  passedCount: number;
  informationalCount: number;
  warningCount: number;
  blockingCount: number;
  requiresStaffReviewCount: number;
  pendingCount: number;
  unavailableCount: number;
  notApplicableCount: number;
  deduplicatedOpenIssuesCount: number;
}

export interface ValidationRunRecord {
  runId: string;
  applicationId: string;
  ownerUserId: string;
  trigger: string;
  scope: ValidationRunScope;
  targetCategoryKey?: FieldCategory | null;
  affectedRuleIds: string[];
  affectedFieldKeys: string[];
  rulesVersion: string;
  validationEngineVersion: string;
  referenceDataVersion: string;
  applicationRevision: number;
  startedAt: string;
  completedAt: string;
  status: 'completed' | 'partial' | 'unavailable';
  summary: ValidationSummaryCounts;
  isStale: boolean;
}

export interface ValidationContextFieldState {
  fieldKey: string;
  categoryKey: FieldCategory;
  value: string | boolean | string[] | null;
  maskedValue: string | null;
  origin: FieldOriginType;
  isConfirmed: boolean;
  isUnconfirmedSuggestion: boolean;
  hasConflict: boolean;
  conflictIds: string[];
  isInvalid: boolean;
  requiresStaffReview: boolean;
  sensitivity: FieldSensitivity;
  documentId?: string | null;
  documentType?: string | null;
  documentVersion?: number | null;
  sourcePage?: number | null;
  isUncertain?: boolean;
}

export interface ValidationContextDocumentState {
  documentId: string;
  documentType: string;
  version: number;
  status: 'uploaded' | 'queued' | 'processing' | 'completed' | 'needs_review' | 'failed';
  qualityVerdict: 'clear' | 'needs_retake' | 'unreadable' | 'unknown';
  isReplaced: boolean;
  uploadedAt: string;
}

export interface ValidationContextConfirmationState {
  categoryKey: FieldCategory;
  confirmed: boolean;
  snapshotHash: string | null;
  confirmedAt: string | null;
  confirmedRevision: number | null;
  isInvalidated: boolean;
  invalidationReason: string | null;
}

export interface ValidationContext {
  applicationId: string;
  ownerUserId: string;
  applicationRevision: number;
  applicationStatus: ApplicationStatus;
  dbStage: DbStage;
  isEditable: boolean;
  authenticatedEmail: string | null;
  phoneNumber: string | null;
  phoneVerified: boolean;
  phoneVerificationRequired?: boolean;
  fields: Record<string, ValidationContextFieldState>;
  documents: ValidationContextDocumentState[];
  confirmations: Record<string, ValidationContextConfirmationState>;
  consentsAcceptedKeys: string[];
  extractionJobsPendingCount: number;
  extractionJobsFailedCount: number;
  brokerCorrectionFieldKeys: string[];
  rulesVersion: string;
  referenceDataVersion: string;
  bankRegistryStatus: 'approved_loaded' | 'pending_approved_seed';
  validationServiceAvailable: boolean;
  liveSubmissionGateOpen: boolean;
  builtAt: string;
}

export type ApplicationReadinessState =
  | 'incomplete'
  | 'processing'
  | 'blocked'
  | 'requires_review'
  | 'ready_for_final_review'
  | 'unavailable';

export interface CategoryValidationSummary {
  categoryKey: FieldCategory;
  title: LocalizedText;
  status: 'valid' | 'incomplete' | 'warning' | 'blocked' | 'processing' | 'requires_review' | 'pending_rules';
  blockingCount: number;
  warningCount: number;
  pendingCount: number;
  requiresStaffReviewCount: number;
  informationalCount: number;
  missingRequiredCount: number;
  unconfirmedSuggestionsCount: number;
  confirmationEligible: boolean;
  confirmationBlockers: LocalizedText[];
  confirmed: boolean;
  confirmationInvalidated: boolean;
  invalidationReason: string | null;
  snapshotHash: string | null;
  confirmedAt: string | null;
}

export interface ApplicationReadinessAssessment {
  applicationId: string;
  readinessState: ApplicationReadinessState;
  mappedDbStatus: ApplicationStatus;
  mappedDbStage: DbStage;
  rulesVersion: string;
  validationEngineVersion: string;
  referenceDataVersion: string;
  applicationRevision: number;
  lastValidationRunId: string | null;
  lastValidatedAt: string | null;
  isStale: boolean;
  summary: ValidationSummaryCounts;
  unconfirmedCategories: FieldCategory[];
  confirmedCategories: FieldCategory[];
  invalidatedCategories: FieldCategory[];
  blockingIssuesCount: number;
  pendingProcessingCount: number;
  staffReviewCount: number;
  canProceedToFinalReview: boolean;
  finalSubmissionEnabled: false;
  externalCdsSubmissionClaimed: false;
  autoConsentAccepted: false;
  reasons: LocalizedText[];
  nextAction: {
    actionType: ValidationActionType;
    targetFieldKey?: string | null;
    targetCategoryKey?: FieldCategory | null;
    targetDocumentType?: string | null;
    label: LocalizedText;
  } | null;
}

export interface ResolutionPlanStep {
  priority: number;
  resultId: string;
  rootCauseKey: string;
  actionType: ValidationActionType;
  severity: ValidationSeverity;
  categoryKey: FieldCategory | 'documents' | 'application';
  targetFieldKey: string | null;
  targetDocumentType: string | null;
  requiresExplicitConfirmation: boolean;
  label: LocalizedText;
  explanation: LocalizedText;
}
