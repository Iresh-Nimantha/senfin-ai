import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import type { FieldCategory, FieldSensitivity } from '../../src/lib/onboarding/field-registry';
import type { ApplicationStatus } from '../../src/lib/supabase/types';
import type { DatabaseOnboardingStage } from '../../src/lib/validation/schemas';
import type { ConsentAcceptanceRecord, EvaluatedConsentRequirement } from '../consent/types';
import type { FieldOriginType } from '../reconciliation/types';
import type {
  ValidationResultRecord,
  ValidationSummaryCounts as ValidationSummary,
} from '../validation/types';

export const SUBMISSION_ENGINE_VERSION = '2026.15.1';
export const SUBMISSION_SNAPSHOT_SCHEMA_VERSION = '1.0.0';
export const SUBMISSION_REFERENCE_PREFIX = 'SEN-CDS-2026';
export const PREPARED_SUBMISSION_TTL_MS = 10 * 60 * 1000;

export type LocalizedText = Record<SupportedLocale, string>;

export type SubmissionReadinessState =
  | 'incomplete'
  | 'processing'
  | 'blocked'
  | 'ready_for_final_review'
  | 'ready_for_consent'
  | 'ready_for_submission'
  | 'submitted'
  | 'unavailable';

export interface BrokerSummary {
  companyCode: string | null;
  brokerDisplayName: string;
  branchId: string | null;
  branchDisplayName: string | null;
  adviserId: string | null;
  assignedAdviserName: string | null;
  reviewQueue: 'assigned_adviser' | 'unassigned_review_queue';
  assignmentStatus: 'assigned' | 'pending_staff_assignment';
  staffReviewFlags: string[];
}

export interface ApplicationSummaryField {
  fieldKey: string;
  label: LocalizedText;
  maskedDisplayValue: string | null;
  hasValue: boolean;
  origin: FieldOriginType;
  sensitivity: FieldSensitivity;
  isConfirmed: boolean;
  hasConflict: boolean;
}

export interface ApplicationSummaryCategory {
  categoryKey: FieldCategory;
  title: LocalizedText;
  fields: ApplicationSummaryField[];
  confirmationStatus: 'confirmed' | 'unconfirmed' | 'invalidated' | 'not_required';
  snapshotHashPrefix: string | null;
  validationStatus: 'valid' | 'warning' | 'blocked' | 'pending' | 'processing' | 'requires_review';
  blockingCount: number;
  warningCount: number;
  editable: boolean;
}

export interface ApplicationSummaryDocumentItem {
  documentId: string;
  documentType: string;
  version: number;
  uploadStatus: 'uploaded' | 'missing';
  processingStatus: 'uploaded' | 'queued' | 'processing' | 'completed' | 'needs_review' | 'failed';
  qualityVerdict: string;
  replacementRequired: boolean;
  legallyVerified: false;
  accessMode: 'private_short_lived';
}

export interface ApplicationSummary {
  applicationId: string;
  applicationReference: string | null;
  applicationStatus: ApplicationStatus;
  dbStage: DatabaseOnboardingStage;
  applicationRevision: number;
  rulesVersion: string;
  consentRegistryVersion: string;
  applicantDisplayName: string;
  categories: ApplicationSummaryCategory[];
  documentSummary: {
    totalActive: number;
    pendingProcessingCount: number;
    replacementRequiredCount: number;
    items: ApplicationSummaryDocumentItem[];
  };
  confirmationSummary: {
    confirmedCount: number;
    requiredCount: number;
    invalidatedCategories: FieldCategory[];
    unconfirmedCategories: FieldCategory[];
  };
  validationSummary: ValidationSummary;
  outstandingWarnings: Array<{
    ruleId: string;
    categoryKey: string;
    message: LocalizedText;
    technicalReasonCode: string;
  }>;
  staffReviewRequirements: Array<{
    ruleId: string;
    categoryKey: string;
    reasonCode: string;
    message: LocalizedText;
  }>;
  brokerSummary: BrokerSummary;
  consentRequirements: EvaluatedConsentRequirement[];
  readinessState: SubmissionReadinessState;
  externalCdsApiConnected: false;
  generatedAt: string;
}

export interface SubmissionReadinessResult {
  applicationId: string;
  applicationRevision: number;
  rulesVersion: string;
  consentRegistryVersion: string;
  readinessState: SubmissionReadinessState;
  mappedDbStatus: ApplicationStatus;
  mappedDbStage: DatabaseOnboardingStage;
  blockingIssues: Array<{
    ruleId: string;
    categoryKey: string;
    technicalReasonCode: string;
    message: LocalizedText;
  }>;
  pendingRequirements: Array<{
    ruleId: string;
    categoryKey: string;
    technicalReasonCode: string;
    message: LocalizedText;
  }>;
  warnings: Array<{
    ruleId: string;
    categoryKey: string;
    technicalReasonCode: string;
    message: LocalizedText;
  }>;
  requiredConfirmations: FieldCategory[];
  requiredConsents: string[];
  staffReviewRequirements: string[];
  permittedActions: string[];
  liveSubmissionGateOpen: boolean;
  externalCdsApiConnected: false;
  evaluatedAt: string;
}

export interface ApplicationSubmissionSnapshot {
  schemaVersion: string;
  submissionId: string;
  submissionSequence: number;
  applicationId: string;
  ownerUserId: string;
  applicationRevision: number;
  rulesVersion: string;
  consentRegistryVersion: string;
  confirmedAnswers: Record<
    string,
    {
      categoryKey: string;
      value: string | boolean | null;
      origin: FieldOriginType;
      isConfirmed: boolean;
      questionVersion: string;
    }
  >;
  complianceAnswers: Record<string, string | boolean | null>;
  activeDocuments: Array<{
    documentId: string;
    documentType: string;
    version: number;
    checksum: string;
    qualityVerdict: string;
  }>;
  categoryConfirmationHashes: Record<string, string>;
  consentRecords: Array<{
    consentKey: string;
    accepted: boolean;
    textVersion: string;
    contentHash: string;
    language: SupportedLocale;
    acceptanceMethod: string;
  }>;
  validationRunId: string;
  staffReviewRouting: {
    reviewQueue: BrokerSummary['reviewQueue'];
    staffReviewFlags: string[];
  };
  snapshotHash: string;
  submittedAt: string;
}

export interface PreparedSubmissionAction {
  preparationId: string;
  applicationId: string;
  ownerUserId: string;
  expectedRevision: number;
  snapshotHash: string;
  rulesVersion: string;
  consentVersions: Record<string, string>;
  categoryHashes: Record<string, string>;
  documentVersions: Record<string, number>;
  idempotencyKey: string;
  expiresAt: string;
  createdAt: string;
  invalidatedAt: string | null;
  invalidationReason: string | null;
  consumedAt: string | null;
}

export interface SubmissionRecord {
  submissionId: string;
  submissionSequence: number;
  submissionReference: string;
  applicationId: string;
  ownerUserId: string;
  applicationRevision: number;
  rulesVersion: string;
  consentRegistryVersion: string;
  submissionStatus: 'submitted' | 'under_review' | 'approved' | 'rejected' | 'withdrawn';
  snapshot: ApplicationSubmissionSnapshot;
  snapshotHash: string;
  idempotencyKey: string;
  brokerSummary: BrokerSummary;
  externalCdsStatus: 'not_submitted_external_api_unavailable';
  submittedAt: string;
}

export interface SubmissionReceipt {
  submissionId: string;
  submissionReference: string;
  applicationId: string;
  submittedAt: string;
  submissionStatus: SubmissionRecord['submissionStatus'];
  applicantDisplayName: string;
  brokerDisplayName: string;
  assignedAdviserName: string | null;
  reviewQueue: BrokerSummary['reviewQueue'];
  externalCdsStatus: 'not_submitted_external_api_unavailable';
  externalCdsAccountOpened: false;
  nextSteps: LocalizedText[];
  permittedActions: string[];
  acknowledgmentNotice: LocalizedText;
}

export interface HandoverOutboxEvent {
  eventId: string;
  eventVersion: string;
  eventType: 'broker.handover.requested';
  submissionId: string;
  submissionReference: string;
  applicationId: string;
  ownerUserId: string;
  reviewQueue: BrokerSummary['reviewQueue'];
  staffReviewFlags: string[];
  deliveryStatus: 'pending' | 'delivered' | 'failed_retrying' | 'dead_letter';
  attempts: number;
  maxAttempts: number;
  lastErrorSanitized: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmissionAuditEvent {
  eventId: string;
  actorUserId: string;
  applicationId: string;
  eventType:
    | 'final_review_prepared'
    | 'consent_accepted'
    | 'consent_invalidated'
    | 'submission_prepared'
    | 'submission_committed'
    | 'submission_rejected'
    | 'submission_duplicate_recovered'
    | 'broker_handover_created'
    | 'broker_handover_delivery_failed'
    | 'application_status_transitioned';
  entityRef: string;
  timestamp: string;
  metadata: Record<string, string | number | boolean | null>;
}

export interface IdempotencyEntry {
  ownerUserId: string;
  applicationId: string;
  idempotencyKey: string;
  snapshotHash: string;
  submissionId: string;
  createdAt: string;
}

export type CategoryEditInput = {
  categoryKey: FieldCategory;
  expectedRevision: number;
  updates: Record<string, string>;
};

export interface SubmissionCommitContext {
  validationRunId: string;
  validationResults: readonly ValidationResultRecord[];
  consentRecords: readonly ConsentAcceptanceRecord[];
}
