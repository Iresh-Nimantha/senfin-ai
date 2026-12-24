import type { ApplicationStatus } from '../../src/lib/supabase/types';
import type {
  DatabaseOnboardingStage,
  UiOnboardingStageId,
} from '../../src/lib/validation/schemas';
import type { FieldCategory, FieldRequirementStatus, FieldSensitivity } from '../../src/lib/onboarding/field-registry';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';

export const WORKFLOW_RULES_VERSION = '2026.09.1';

export type LocalizedText = Record<SupportedLocale, string>;

export type ApplicabilityResult =
  | 'required'
  | 'optional'
  | 'not_applicable'
  | 'unknown'
  | 'requires_review';

export type StageProgressState =
  | 'not_started'
  | 'in_progress'
  | 'waiting'
  | 'completed'
  | 'requires_attention'
  | 'blocked';

export type FieldProvenanceSource =
  | 'authenticated_account'
  | 'verified_mobile'
  | 'nic_front'
  | 'nic_back'
  | 'passport_bio'
  | 'bank_proof'
  | 'address_proof'
  | 'tin_evidence'
  | 'selfie'
  | 'broker_requested'
  | 'deterministic_derivation'
  | 'applicant_entered'
  | 'authorized_staff_correction';

export type FieldValueState =
  | 'missing'
  | 'extracted'
  | 'suggested'
  | 'conflicting'
  | 'applicant_confirmed'
  | 'validation_failed'
  | 'staff_reviewed';

export type RegistrationDocumentType =
  | 'nic_front'
  | 'nic_back'
  | 'bank_proof'
  | 'address_proof'
  | 'selfie'
  | 'broker_requested'
  | 'tin_evidence';

/**
 * Maps Phase 09 logical document types to compatible database `senfin_documents.document_type`
 * classifications while preventing unsupported writes without approved schema changes.
 */
export const DB_DOCUMENT_TYPE_ALIAS_MAP: Record<RegistrationDocumentType, string[]> = {
  nic_front: ['nic_front'],
  nic_back: ['nic_back'],
  bank_proof: ['bank_proof', 'bank_statement', 'bank_confirmation'],
  address_proof: ['address_proof', 'proof_of_address', 'utility_bill'],
  selfie: ['selfie'],
  broker_requested: ['broker_requested'],
  tin_evidence: ['tin_evidence'],
};

export type RegistrationTaskType =
  | 'authenticate'
  | 'verify_phone'
  | 'initialize_application'
  | 'upload_document'
  | 'replace_document'
  | 'wait_for_extraction'
  | 'resolve_document_quality'
  | 'resolve_field_conflict'
  | 'provide_missing_information'
  | 'review_category'
  | 'confirm_category'
  | 'review_application'
  | 'provide_consent'
  | 'submit_application'
  | 'respond_to_broker_correction';

export type WorkflowTaskState =
  | 'pending'
  | 'in_progress'
  | 'waiting'
  | 'blocked'
  | 'completed';

export type WorkflowEventType =
  | 'application_initialized'
  | 'application_resumed'
  | 'contact_verification_completed'
  | 'document_uploaded'
  | 'document_processing_started'
  | 'document_processing_completed'
  | 'document_processing_failed'
  | 'field_value_updated'
  | 'field_conflict_detected'
  | 'field_conflict_resolved'
  | 'category_confirmed'
  | 'category_confirmation_invalidated'
  | 'application_ready_for_review'
  | 'application_submitted'
  | 'broker_correction_received';

/**
 * Safe allowlisted declarative condition AST.
 * Never evaluates JavaScript, SQL, or model-generated expressions.
 */
export type ConditionExpression =
  | { op: 'always' }
  | { op: 'never' }
  | { op: 'pending_rule_approval'; ruleRef: string }
  | { op: 'answer_equals'; fieldKey: string; value: string | number | boolean }
  | { op: 'answer_in'; fieldKey: string; values: Array<string | number | boolean> }
  | { op: 'answer_not_empty'; fieldKey: string }
  | { op: 'document_present'; documentType: RegistrationDocumentType }
  | { op: 'document_quality_issue'; documentType: RegistrationDocumentType }
  | { op: 'has_field_conflict'; fieldKey?: string }
  | { op: 'has_broker_request'; documentType?: RegistrationDocumentType }
  | { op: 'extraction_failed'; documentType?: RegistrationDocumentType }
  | { op: 'not'; expr: ConditionExpression }
  | { op: 'all'; exprs: ConditionExpression[] }
  | { op: 'any'; exprs: ConditionExpression[] };

export interface ConditionEvaluationContext {
  answers: Record<string, unknown>;
  presentDocuments: Set<string>;
  qualityIssueDocuments: Set<string>;
  failedExtractionDocuments: Set<string>;
  conflictingFieldKeys: Set<string>;
  brokerRequestedDocuments: Set<string>;
  hasAnyBrokerCorrection: boolean;
  approvedRuleFlags: Set<string>;
}

export interface ConditionEvaluationResult {
  applicability: ApplicabilityResult;
  reason: string;
  ruleRef?: string;
}

export interface WorkflowFieldDefinition {
  fieldKey: string;
  categoryKey: FieldCategory;
  labels: LocalizedText;
  description: LocalizedText;
  dataType: 'text' | 'date' | 'email' | 'phone' | 'select' | 'boolean' | 'currency' | 'identifier';
  baseRequirementStatus: FieldRequirementStatus;
  requiredCondition: ConditionExpression;
  applicabilityCondition: ConditionExpression;
  acceptedEvidenceSources: FieldProvenanceSource[];
  extractionEligible: boolean;
  derivationEligible: boolean;
  editable: boolean;
  requiresExplicitConfirmation: boolean;
  allowAutoConfirm: false;
  neverInventDefault: boolean;
  validationRuleRefs: string[];
  sensitivity: FieldSensitivity;
  displayOrder: number;
  rulesVersion: string;
}

export interface WorkflowDocumentDefinition {
  documentType: RegistrationDocumentType;
  category: 'identity' | 'banking' | 'address' | 'verification' | 'tax' | 'broker';
  displayName: LocalizedText;
  description: LocalizedText;
  acceptedFormats: string[];
  maxFileSizeBytes: number;
  requiredCondition: ConditionExpression;
  applicabilityCondition: ConditionExpression;
  supportedFields: string[];
  replacementPolicy: 'replace_with_new_revision' | 'append_supporting' | 'staff_approved_only';
  qualityRequirements: string[];
  approvalRequirement: 'approved' | 'conditional_pending_approval';
  schemaCompatibility: 'existing' | 'requires_schema_verification';
  rulesVersion: string;
}

export interface WorkflowDocumentSnapshot {
  id: string;
  documentType: string;
  uploadedAt: string;
  revision: number;
  qualityState: 'unknown' | 'clear' | 'needs_retake' | 'unreadable';
  extractionStatus: 'idle' | 'queued' | 'processing' | 'completed' | 'failed' | 'needs_review';
  lastError?: string | null;
}

export interface WorkflowExtractedFieldSnapshot {
  fieldKey: string;
  valueState: FieldValueState;
  provenance: FieldProvenanceSource;
  sourceRef?: string | null;
  confidence: number | null;
  hasConflict: boolean;
  candidateCount: number;
  confirmed: boolean;
  /** Masked / minimized preview — never exposes raw restricted identity or bank numbers to AI context */
  hasValue: boolean;
  safeDisplayHint?: string | null;
}

export interface WorkflowCategoryConfirmationSnapshot {
  categoryKey: string;
  confirmed: boolean;
  confirmedAt: string | null;
  snapshotHash?: string | null;
}

export interface WorkflowCorrectionRequestSnapshot {
  id: string;
  requestType: string;
  status: string;
  targetDocumentType?: string | null;
  targetFieldKey?: string | null;
  createdAt: string;
}

export interface WorkflowApplicationSummary {
  id: string;
  userId: string;
  referenceCode: string | null;
  status: ApplicationStatus;
  dbStage: DatabaseOnboardingStage;
  revision: number;
  rulesVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowInputState {
  isAuthenticated: boolean;
  userId: string | null;
  phoneVerified: boolean;
  phoneVerificationRequired?: boolean;
  maskedPhoneNumber: string | null;
  emailAvailable: boolean;
  application: WorkflowApplicationSummary | null;
  multipleApplicationsCount: number;
  answers: Record<string, unknown>;
  documents: WorkflowDocumentSnapshot[];
  extractedFields: WorkflowExtractedFieldSnapshot[];
  categoryConfirmations: WorkflowCategoryConfirmationSnapshot[];
  complianceAnsweredKeys: string[];
  acceptedConsentKeys: string[];
  brokerCorrections: WorkflowCorrectionRequestSnapshot[];
  hasAssignedAdviser: boolean;
  featureGates: {
    liveOnboardingEnabled: boolean;
    documentUploadsEnabled: boolean;
    extractionPipelineEnabled: boolean;
    adaptiveFormsEnabled: boolean;
    finalSubmissionEnabled: boolean;
    securityAuditVerified: boolean;
  };
  approvedRuleFlags?: string[];
  nowIso?: string;
}

export interface ResolvedDocumentRequirement {
  documentType: RegistrationDocumentType;
  displayName: LocalizedText;
  description: LocalizedText;
  category: WorkflowDocumentDefinition['category'];
  applicability: ApplicabilityResult;
  reason: string;
  acceptedFormats: string[];
  maxFileSizeBytes: number;
  uploaded: boolean;
  qualityState: WorkflowDocumentSnapshot['qualityState'];
  extractionStatus: WorkflowDocumentSnapshot['extractionStatus'];
  needsReplacement: boolean;
  schemaCompatibility: WorkflowDocumentDefinition['schemaCompatibility'];
  approvalRequirement: WorkflowDocumentDefinition['approvalRequirement'];
  rulesVersion: string;
}

export interface ResolvedFieldRequirement {
  fieldKey: string;
  categoryKey: FieldCategory;
  labels: LocalizedText;
  dataType: WorkflowFieldDefinition['dataType'];
  applicability: ApplicabilityResult;
  reason: string;
  baseRequirementStatus: FieldRequirementStatus;
  valueState: FieldValueState;
  provenance: FieldProvenanceSource | null;
  hasValue: boolean;
  hasConflict: boolean;
  confirmed: boolean;
  requiresExplicitConfirmation: boolean;
  sensitivity: FieldSensitivity;
  editable: boolean;
  displayOrder: number;
  rulesVersion: string;
}

export interface ResolvedCategoryState {
  categoryKey: FieldCategory;
  title: LocalizedText;
  requiredFieldCount: number;
  completedFieldCount: number;
  missingFieldKeys: string[];
  conflictingFieldKeys: string[];
  pendingRuleFieldKeys: string[];
  isComplete: boolean;
  confirmed: boolean;
  confirmationInvalidated: boolean;
  currentSnapshotHash: string;
  confirmedAt: string | null;
  requiresConfirmation: boolean;
  state: StageProgressState;
}

export interface WorkflowTask {
  taskId: string;
  applicationId: string | null;
  taskType: RegistrationTaskType;
  title: LocalizedText;
  description: LocalizedText;
  stageId: UiOnboardingStageId;
  categoryKey: FieldCategory | null;
  documentType: RegistrationDocumentType | null;
  fieldKey: string | null;
  priority: number;
  applicability: ApplicabilityResult;
  prerequisites: string[];
  allowedActions: string[];
  state: WorkflowTaskState;
  canRunInParallel: boolean;
  revision: number | null;
  featureGateReason: string | null;
}

export interface StageProgressItem {
  stageId: UiOnboardingStageId;
  order: number;
  mappedDbStage: DatabaseOnboardingStage;
  labels: LocalizedText;
  shortLabels: LocalizedText;
  state: StageProgressState;
  requiredCount: number;
  completedCount: number;
  blockingReasons: string[];
}

export interface WorkflowProgressSummary {
  stages: StageProgressItem[];
  currentUiStage: UiOnboardingStageId;
  mappedDbStage: DatabaseOnboardingStage;
  requiredRequirementsTotal: number;
  requiredRequirementsCompleted: number;
  percentage: number;
  modelNote: string;
}

export interface NextActionResolution {
  recommendedTask: WorkflowTask | null;
  parallelPermittedTasks: WorkflowTask[];
  allowedActions: string[];
  blockedActions: Array<{ action: string; reasonCode: string; message: string }>;
}

export interface SubmissionReadinessReport {
  canSubmit: boolean;
  readinessStatus: 'ready' | 'blocked_requirements' | 'blocked_future_phase' | 'locked_status';
  readyItems: string[];
  blockers: Array<{
    code: string;
    category: 'auth' | 'documents' | 'extraction' | 'conflicts' | 'fields' | 'confirmations' | 'compliance' | 'consent' | 'status' | 'phase_gate';
    message: string;
    stageId: UiOnboardingStageId;
  }>;
  expectedRevision: number | null;
  applicationStatus: ApplicationStatus | null;
  note: string;
}

export interface RegistrationWorkflowSnapshot {
  rulesVersion: string;
  evaluatedAtIso: string;
  hasApplication: boolean;
  requiresApplicationSelection: boolean;
  multipleApplicationsCount: number;
  application: WorkflowApplicationSummary | null;
  stageId: UiOnboardingStageId;
  mappedDbStage: DatabaseOnboardingStage;
  isEditableByApplicant: boolean;
  requirements: {
    documents: ResolvedDocumentRequirement[];
    fields: ResolvedFieldRequirement[];
    unknownRuleCount: number;
    pendingApprovalCount: number;
  };
  categories: ResolvedCategoryState[];
  tasks: WorkflowTask[];
  nextAction: NextActionResolution;
  progress: WorkflowProgressSummary;
  readiness: SubmissionReadinessReport;
  capabilityBoundaries: {
    documentUploadsOperational: boolean;
    extractionPipelineOperational: boolean;
    adaptiveFormsOperational: boolean;
    finalSubmissionOperational: boolean;
    securityAuditVerified: boolean;
  };
}

export interface WorkflowEventRecord {
  eventId: string;
  idempotencyKey: string;
  eventType: WorkflowEventType;
  applicationId: string | null;
  actorUserId: string | null;
  actorRole: 'applicant' | 'system' | 'staff';
  rulesVersion: string;
  occurredAtIso: string;
  payload: Record<string, string | number | boolean | null | string[]>;
}
