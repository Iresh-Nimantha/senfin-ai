import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import type { FieldCategory, FieldSensitivity } from '../../src/lib/onboarding/field-registry';
import type { ApplicationStatus } from '../../src/lib/supabase/types';
import type { ConsentAcceptanceRecord } from '../consent/types';
import type { FieldOriginType } from '../reconciliation/types';
import type {
  BrokerSummary,
  SubmissionRecord,
} from '../submission/types';
import type { ValidationResultRecord } from '../validation/types';

export const CORRECTION_ENGINE_VERSION = '2026.17.1';
export const CORRECTION_RULESET_VERSION = '1.0.0';
export const PREPARED_RESUBMISSION_TTL_MS = 10 * 60 * 1000;

export const CORRECTION_ITEM_TYPES = [
  'field_update',
  'document_replacement',
  'additional_document',
  'missing_information',
  'clarification',
  'compliance_follow_up',
  'tax_information_update',
  'confirmation_required',
] as const;

export type CorrectionItemType = (typeof CORRECTION_ITEM_TYPES)[number];

export const CORRECTION_REASON_CODES = [
  'missing_required_information',
  'unreadable_document',
  'incomplete_document',
  'incorrect_document_type',
  'identity_information_discrepancy',
  'name_discrepancy',
  'dob_discrepancy',
  'address_discrepancy',
  'bank_account_discrepancy',
  'missing_supporting_evidence',
  'invalid_field_format',
  'additional_compliance_information_required',
  'additional_tax_information_required',
  'applicant_clarification_required',
] as const;

export type CorrectionReasonCode = (typeof CORRECTION_REASON_CODES)[number];

export const CORRECTION_LIFECYCLE_STATES = [
  'requested',
  'viewed',
  'in_progress',
  'processing',
  'requires_review',
  'ready_for_resubmission',
  'resubmitted',
  'resolved',
  'reopened',
  'cancelled',
] as const;

export type CorrectionLifecycleState = (typeof CORRECTION_LIFECYCLE_STATES)[number];

export const REPLACEMENT_COMPARISON_CLASSES = [
  'unchanged',
  'corrected',
  'new_candidate',
  'formatting_difference',
  'material_conflict',
  'missing',
  'requires_review',
] as const;

export type ReplacementComparisonClass = (typeof REPLACEMENT_COMPARISON_CLASSES)[number];

export type LocalizedText = Record<SupportedLocale, string>;

export interface CorrectionTypeRegistryEntry {
  itemType: CorrectionItemType;
  label: LocalizedText;
  permittedActions: readonly string[];
  allowsFieldEdit: boolean;
  allowsDocumentReplacement: boolean;
  allowsAdditionalDocument: boolean;
  requiresClarificationMessage: boolean;
  requiresReconfirmation: boolean;
  requiresStaffReviewAfterResubmit: boolean;
  resolutionCondition: string;
}

export interface CorrectionReasonRegistryEntry {
  reasonCode: CorrectionReasonCode;
  label: LocalizedText;
  defaultExplanation: LocalizedText;
  recommendedItemTypes: readonly CorrectionItemType[];
  isFormalRegulatoryReason: boolean;
}

export interface CorrectionItemRecord {
  correctionItemId: string;
  correctionRequestId: string;
  applicationId: string;
  itemType: CorrectionItemType;
  categoryKey: FieldCategory;
  affectedFieldKeys: string[];
  affectedDocumentTypes: string[];
  affectedDocumentReferences: string[];
  requiredAction: string;
  reasonCode: CorrectionReasonCode;
  applicantVisibleReason: string;
  evidenceReferences: string[];
  dependencyReferences: string[];
  requiredState: 'required' | 'conditional' | 'optional';
  itemStatus: CorrectionLifecycleState;
  staffAccepted: boolean;
  staffAcceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface CorrectionRequestRecord {
  correctionRequestId: string;
  applicationId: string;
  ownerUserId: string;
  originalSubmissionId: string;
  originalSubmissionSequence: number;
  requestedByStaffReference: string;
  applicableBrokerScope: {
    companyId: string | null;
    branchId: string | null;
    assignmentRevision: number;
  };
  requestVersion: number;
  requestStatus: CorrectionLifecycleState;
  reasonCode: CorrectionReasonCode;
  applicantVisibleExplanation: string;
  correctionItems: CorrectionItemRecord[];
  supersedesRequestId: string | null;
  createdAt: string;
  updatedAt: string;
  dueAt: string | null;
  resolvedAt: string | null;
  resolvedByStaffReference: string | null;
}

export interface ReplacementDocumentVersionRecord {
  documentId: string;
  replacesDocumentId: string | null;
  documentType: string;
  version: number;
  checksum: string;
  originalChecksum: string | null;
  workingRevisionId: string;
  extractionJobId: string | null;
  extractionConfigVersion: string;
  fieldRegistryVersion: string;
  processingStatus: 'queued' | 'processing' | 'completed' | 'needs_review' | 'failed' | 'superseded' | 'cancelled';
  qualityVerdict: 'clear' | 'needs_retake' | 'unreadable' | 'unknown';
  extractedCandidates: Record<string, string>;
  uploadedAt: string;
  isActive: boolean;
}

export interface ClarificationSubmissionRecord {
  clarificationId: string;
  correctionItemId: string;
  correctionRequestId: string;
  messageId: string;
  body: string;
  attachmentDocumentIds: string[];
  aiDraftAssisted: boolean;
  sentByUserId: string;
  sentAt: string;
  staffAccepted: boolean;
}

export interface CorrectionWorkingRevisionRecord {
  workingRevisionId: string;
  applicationId: string;
  ownerUserId: string;
  originalSubmissionId: string;
  correctionRequestIds: string[];
  correctionRequestVersions: Record<string, number>;
  workingRevisionNumber: number;
  status: 'active' | 'resubmitted' | 'superseded' | 'abandoned';
  proposedFieldValues: Record<string, string | boolean | null>;
  proposedFieldOrigins: Record<string, FieldOriginType>;
  confirmedProposedFields: string[];
  replacementDocuments: Record<string, ReplacementDocumentVersionRecord[]>;
  additionalDocumentIds: string[];
  clarifications: ClarificationSubmissionRecord[];
  reconfirmedCategories: Record<
    string,
    {
      snapshotHash: string;
      confirmedAt: string;
      rulesVersion: string;
    }
  >;
  invalidatedCategories: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface CorrectionScopePolicy {
  applicationId: string;
  activeRequestIds: string[];
  editableFieldKeys: string[];
  dependentCalculatedFieldKeys: string[];
  replaceableDocumentTypes: string[];
  authorizedAdditionalDocumentTypes: string[];
  requiredClarificationItemIds: string[];
  requiredReconfirmationCategories: FieldCategory[];
  requiresAdditionalStaffAuthFieldKeys: string[];
  readOnlyFieldKeys: string[];
  overlappingFieldConflicts: Array<{
    fieldKey: string;
    requestIds: string[];
    resolutionRequired: boolean;
  }>;
  outdatedRequestIds: string[];
}

export interface FieldDiffEntry {
  fieldKey: string;
  label: LocalizedText;
  categoryKey: FieldCategory;
  sensitivity: FieldSensitivity;
  changeKind: 'changed' | 'added' | 'removed' | 'unchanged';
  previousValueMasked: string | null;
  proposedValueMasked: string | null;
  previousValueProtected: string | null;
  proposedValueProtected: string | null;
  previousOrigin: FieldOriginType;
  proposedOrigin: FieldOriginType;
  reason: string | null;
  validationStatus: 'valid' | 'warning' | 'blocking' | 'requires_review' | 'pending';
  requiresReconfirmation: boolean;
  isSensitive: boolean;
}

export interface DocumentDiffEntry {
  documentType: string;
  changeKind: 'replaced' | 'added' | 'unchanged';
  originalDocumentId: string | null;
  originalVersion: number | null;
  originalChecksumPrefix: string | null;
  replacementDocumentId: string | null;
  replacementVersion: number | null;
  replacementChecksumPrefix: string | null;
  processingStatus: string;
  qualityVerdict: string;
}

export interface CorrectionDiffReport {
  applicationId: string;
  originalSubmissionId: string;
  workingRevisionId: string;
  workingRevisionNumber: number;
  changedFields: FieldDiffEntry[];
  addedFields: FieldDiffEntry[];
  removedFields: FieldDiffEntry[];
  replacedDocuments: DocumentDiffEntry[];
  addedDocuments: DocumentDiffEntry[];
  changedDeclarationKeys: string[];
  invalidatedCategories: FieldCategory[];
  preservedCategories: FieldCategory[];
  reconfirmedCategories: FieldCategory[];
  consentReevaluationRequired: boolean;
  requiredRenewedConsentKeys: string[];
  validationChanges: Array<{
    ruleId: string;
    previousSeverity: string | null;
    currentSeverity: string;
    message: string;
  }>;
  generatedAt: string;
}

export interface ReplacementComparisonItem {
  fieldKey: string;
  originalSubmittedValue: string | null;
  currentWorkingValue: string | null;
  replacementExtractedValue: string | null;
  classification: ReplacementComparisonClass;
  requiresApplicantConfirmation: boolean;
  requiresStaffReview: boolean;
  note: string;
}

export interface CorrectionConsentEvaluation {
  consentKey: string;
  title: LocalizedText;
  isApplicable: boolean;
  previousConsentValid: boolean;
  requiresRenewal: boolean;
  reason:
    | 'unchanged_and_valid'
    | 'material_change_invalidated'
    | 'declaration_changed'
    | 'agreement_version_changed'
    | 'submission_bound_snapshot_changed'
    | 'never_accepted';
  textVersion: string;
  legalTextApproved: boolean;
}

export type CorrectionReadinessState =
  | 'incomplete'
  | 'processing'
  | 'blocked'
  | 'requires_review'
  | 'ready_for_resubmission'
  | 'resubmitted'
  | 'unavailable';

export interface CorrectionProgressMetrics {
  totalApplicableItems: number;
  applicantCompletedItems: number;
  pendingProcessingItems: number;
  outstandingValidationIssues: number;
  requiredReconfirmations: number;
  completedReconfirmations: number;
  outstandingConsents: number;
  applicantCompletionPercentage: number;
  staffAcceptedItems: number;
  brokerResolutionPercentage: number;
}

export interface CorrectionReadinessReport {
  applicationId: string;
  workingRevisionId: string | null;
  workingRevisionNumber: number;
  activeRequestIds: string[];
  readinessState: CorrectionReadinessState;
  progress: CorrectionProgressMetrics;
  blockingItemIds: string[];
  processingItemIds: string[];
  validationResults: ValidationResultRecord[];
  requiredReconfirmationCategories: FieldCategory[];
  consentEvaluations: CorrectionConsentEvaluation[];
  requiresStaffReview: boolean;
  staffReviewReasons: string[];
  permittedActions: string[];
  evaluatedAt: string;
}

export interface PreparedResubmissionAction {
  preparationId: string;
  applicationId: string;
  ownerUserId: string;
  previousSubmissionId: string;
  previousSubmissionSequence: number;
  workingRevisionId: string;
  workingRevisionNumber: number;
  correctionRequestIds: string[];
  correctionRequestVersions: Record<string, number>;
  snapshotHash: string;
  rulesVersion: string;
  idempotencyKey: string;
  expiresAt: string;
  createdAt: string;
  invalidatedAt: string | null;
  invalidationReason: string | null;
  consumedAt: string | null;
}

export interface SubmissionVersionHistoryEntry {
  submissionId: string;
  parentSubmissionId: string | null;
  submissionSequence: number;
  submissionReference: string;
  applicationId: string;
  snapshotHash: string;
  applicationRevision: number;
  rulesVersion: string;
  consentRegistryVersion: string;
  correctionRequestIds: string[];
  documentVersions: Record<string, number>;
  consentVersions: Record<string, string>;
  submissionStatus: SubmissionRecord['submissionStatus'];
  summaryLabel: string;
  submittedAt: string;
}

export interface CorrectionAuditEvent {
  eventId: string;
  correctionRequestId: string | null;
  applicationId: string;
  actorUserId: string;
  actorRole: 'applicant' | 'staff' | 'system';
  eventType:
    | 'correction.requested'
    | 'correction.scope_changed'
    | 'correction.session_started'
    | 'correction.field_updated'
    | 'correction.document_replaced'
    | 'correction.extraction_completed'
    | 'correction.extraction_stale_ignored'
    | 'correction.clarification_sent'
    | 'correction.validation_updated'
    | 'correction.confirmation_invalidated'
    | 'correction.category_reconfirmed'
    | 'correction.consent_renewed'
    | 'correction.resubmission_prepared'
    | 'correction.resubmitted'
    | 'correction.item_accepted'
    | 'correction.reopened'
    | 'correction.cancelled';
  sanitizedMetadata: Record<string, string | number | boolean | null>;
  timestamp: string;
}

export interface StaffCorrectionActorContext {
  staffUserId: string;
  isActiveStaffAccount: boolean;
  permissions: readonly string[];
  brokerCompanyId: string | null;
  branchId: string | null;
  assignedApplicationIds: readonly string[];
  expectedAssignmentRevision: number;
  aalLevel: 'aal1' | 'aal2';
}

export interface CorrectionResubmissionRecord extends SubmissionRecord {
  parentSubmissionId: string | null;
  correctionRequestIds: string[];
  workingRevisionId: string | null;
  resubmissionSummary: string;
}

export interface CorrectionConsentBundleInput {
  previousConsents: readonly ConsentAcceptanceRecord[];
  changedFieldKeys: readonly string[];
  changedDeclarationKeys: readonly string[];
  previousSnapshotHash: string;
  currentWorkingSnapshotHash: string;
}

export interface CorrectionHandoverSummary {
  applicationId: string;
  originalSubmissionId: string;
  newSubmissionId: string;
  newSubmissionSequence: number;
  correctionRequestIds: string[];
  changedFieldKeys: string[];
  replacedDocumentTypes: string[];
  clarificationCount: number;
  brokerSummary: BrokerSummary;
  preservedAssignment: boolean;
  applicationStatus: ApplicationStatus;
}
