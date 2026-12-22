import type { FieldCategory, FieldSensitivity } from '../../src/lib/onboarding/field-registry';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import type { FieldOriginType, ReconciliationFieldStatus } from '../reconciliation/types';

export const QUESTIONNAIRE_RULES_VERSION = '2026.13.1';
export const QUESTIONNAIRE_SCHEMA_VERSION = '1.0.0';
export const FIELD_REGISTRY_VERSION = '2026.13.1-fields';
export const ANSWER_EXTRACTION_PROMPT_VERSION = '2026.13.1-interpret';
export const COMPLIANCE_QUESTION_PACK_VERSION = '2026.13.1-pending-legal-signoff';

export type QuestionnaireInputType =
  | 'text'
  | 'textarea'
  | 'email'
  | 'phone'
  | 'numeric'
  | 'currency'
  | 'date'
  | 'select'
  | 'searchable_select'
  | 'radio'
  | 'checkbox'
  | 'multi_select'
  | 'address'
  | 'bank_selector'
  | 'branch_selector'
  | 'document_upload'
  | 'evidence_review'
  | 'conflict_resolution'
  | 'confirmation';

export type QuestionnaireDataType =
  | 'string'
  | 'identifier_string' // NIC, TIN, bank account number — always string, leading zeros preserved
  | 'boolean'
  | 'number'
  | 'date'
  | 'string_array'
  | 'address_object';

export type ApplicabilityState =
  | 'required'
  | 'optional'
  | 'not_applicable'
  | 'unknown'
  | 'requires_review';

export type QuestionRequiredState =
  | 'required'
  | 'conditional_required'
  | 'optional'
  | 'not_applicable'
  | 'pending_rule_approval';

export type QuestionEditableState =
  | 'editable'
  | 'readonly_verified'
  | 'locked'
  | 'requires_otp_flow';

export type LocalizedCopy = Record<SupportedLocale, string>;

export type ConditionExpression =
  | { op: 'always' }
  | { op: 'never' }
  | { op: 'equals'; fieldKey: string; value: string | number | boolean }
  | { op: 'not_equals'; fieldKey: string; value: string | number | boolean }
  | { op: 'in'; fieldKey: string; values: Array<string | number | boolean> }
  | { op: 'not_in'; fieldKey: string; values: Array<string | number | boolean> }
  | { op: 'exists'; fieldKey: string }
  | { op: 'missing'; fieldKey: string }
  | { op: 'greater_than'; fieldKey: string; value: number }
  | { op: 'less_than'; fieldKey: string; value: number }
  | { op: 'all'; conditions: ConditionExpression[] }
  | { op: 'any'; conditions: ConditionExpression[] }
  | { op: 'pending_rule_approval'; ruleRef: string };

export type ConditionEvalOutcome = 'true' | 'false' | 'unknown' | 'requires_review';

export interface QuestionOption {
  value: string;
  label: LocalizedCopy;
  description?: LocalizedCopy;
  approvalStatus: 'approved_baseline' | 'reference_registry' | 'pending_approval';
  disabled?: boolean;
}

export interface QuestionValidationRules {
  required: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: LocalizedCopy;
  min?: number;
  max?: number;
  preserveLeadingZeros?: boolean;
  mustBeExplicitChoice?: boolean;
  referenceSource?: 'banks' | 'branches' | 'broker_branches' | 'none';
  parentFieldKey?: string;
  pendingOfficialRule?: boolean;
  customRuleRef?: string;
}

export interface QuestionSourceReference {
  origin: FieldOriginType;
  label: LocalizedCopy;
  documentId?: string | null;
  documentType?: string | null;
  documentVersion?: number | null;
  sourcePage?: number | null;
  derivationRule?: string | null;
  referenceRegistryVersion?: string | null;
  isConfirmed: boolean;
  isUncertain?: boolean;
}

export type QuestionSelectionReason =
  | 'missing_required'
  | 'suggested_awaiting_confirmation'
  | 'invalid_value'
  | 'conflicting_evidence'
  | 'conditional_follow_up'
  | 'unknown_applicability'
  | 'document_required'
  | 'staff_review_required'
  | 'broker_correction_requested'
  | 'already_confirmed'
  | 'not_applicable'
  | 'optional_unanswered';

export interface QuestionnaireQuestion {
  questionId: string;
  fieldKey: string;
  categoryKey: FieldCategory;
  groupKey: string;
  label: LocalizedCopy;
  description: LocalizedCopy;
  helpText: LocalizedCopy;
  placeholder?: LocalizedCopy;
  inputType: QuestionnaireInputType;
  dataType: QuestionnaireDataType;
  requiredState: QuestionRequiredState;
  applicabilityState: ApplicabilityState;
  selectionReason: QuestionSelectionReason;
  reconciliationStatus: ReconciliationFieldStatus;
  suggestedValue: string | boolean | string[] | null;
  maskedSuggestedValue: string | null;
  currentValue: string | boolean | string[] | null;
  sourceReference: QuestionSourceReference | null;
  validationRules: QuestionValidationRules;
  allowedOptions: QuestionOption[];
  optionSource:
    | 'static_approved_baseline'
    | 'bank_reference_registry'
    | 'branch_reference_registry'
    | 'pending_official_list'
    | 'none';
  visibilityConditions: ConditionExpression;
  dependencyFields: string[];
  confirmationRequired: boolean;
  allowAutoConfirm: false;
  isComplianceQuestion: boolean;
  questionVersion: string;
  legalTextLocked: boolean;
  sensitivityClassification: FieldSensitivity;
  editableState: QuestionEditableState;
  displayOrder: number;
  hasConflict: boolean;
  conflictIds: string[];
  validationErrors: LocalizedCopy[];
  requiresDocumentReplacement?: boolean;
  approvalNotice?: LocalizedCopy;
}

export interface QuestionDependencyEdge {
  sourceFieldKey: string;
  targetFieldKey: string;
  kind: 'visibility' | 'options_filter' | 'invalidation' | 'default_suggestion' | 'confirmation_impact';
  reason: string;
}

export interface QuestionnaireCompletionRequirements {
  totalApplicableQuestions: number;
  requiredTotal: number;
  requiredCompleted: number;
  requiredMissing: number;
  suggestedAwaitingConfirmation: number;
  invalidCount: number;
  blockingConflictCount: number;
  pendingSupportingEvidenceCount: number;
  unresolvedConditionalCount: number;
  requiresStaffReviewCount: number;
  alreadyConfirmedCount: number;
  skippedConfirmedCount: number;
  notApplicableCount: number;
  optionalCount: number;
  percentage: number;
  isComplete: boolean;
  blockingReasons: LocalizedCopy[];
}

export type QuestionnaireAction =
  | 'save_draft'
  | 'prepare_answers'
  | 'confirm_answers'
  | 'review_category'
  | 'resolve_conflict'
  | 'upload_document'
  | 'verify_phone_otp'
  | 'resume_later'
  | 'request_staff_review';

export interface QuestionnaireGroup {
  groupKey: string;
  categoryKey: FieldCategory;
  title: LocalizedCopy;
  description: LocalizedCopy;
  questionIds: string[];
  isComplexDeclaration: boolean;
}

export interface QuestionnaireDefinition {
  questionnaireId: string;
  applicationId: string;
  categoryKey: FieldCategory | 'all_active';
  title: LocalizedCopy;
  description: LocalizedCopy;
  language: SupportedLocale;
  rulesVersion: string;
  fieldRegistryVersion: string;
  questionnaireVersion: string;
  referenceDataVersion: string;
  applicationRevision: number;
  isStale: boolean;
  stalenessReasons: string[];
  questions: QuestionnaireQuestion[];
  groups: QuestionnaireGroup[];
  dependencies: QuestionDependencyEdge[];
  circularDependencyErrors: string[];
  completionRequirements: QuestionnaireCompletionRequirements;
  availableActions: QuestionnaireAction[];
  createdAt: string;
}

export type AnswerValue = string | boolean | string[] | null;

export interface DraftAnswerRecord {
  fieldKey: string;
  value: AnswerValue;
  savedAt: string;
  source: 'local_unsaved' | 'server_draft' | 'validated' | 'applicant_confirmed' | 'category_confirmed';
  questionVersion: string;
  applicationRevision: number;
  isCompliance: boolean;
}

export interface QuestionnaireDraftState {
  applicationId: string;
  ownerUserId: string;
  questionnaireId: string;
  rulesVersion: string;
  fieldRegistryVersion: string;
  referenceDataVersion: string;
  applicationRevision: number;
  savedAt: string;
  entries: Record<string, DraftAnswerRecord>;
}

export interface FieldAnswerValidationIssue {
  fieldKey: string;
  code:
    | 'REQUIRED'
    | 'INVALID_TYPE'
    | 'TOO_SHORT'
    | 'TOO_LONG'
    | 'INVALID_FORMAT'
    | 'INVALID_DATE'
    | 'INVALID_OPTION'
    | 'INVALID_REFERENCE'
    | 'BRANCH_BANK_MISMATCH'
    | 'PHONE_OTP_REQUIRED'
    | 'EXPLICIT_CHOICE_REQUIRED'
    | 'FIELD_NOT_ALLOWED'
    | 'READONLY_FIELD'
    | 'CONFLICT_BLOCKED'
    | 'PENDING_RULE_APPROVAL';
  message: LocalizedCopy;
}

export interface FieldAnswerValidationResult {
  valid: boolean;
  normalizedValue: AnswerValue;
  issues: FieldAnswerValidationIssue[];
  warnings: LocalizedCopy[];
}

export interface PreparedAnswerUpdate {
  fieldKey: string;
  proposedValue: AnswerValue;
  maskedValue: string | null;
  previousValue: AnswerValue;
  previousWasConfirmed: boolean;
  sourceType: FieldOriginType;
  sourceReference: string;
  questionVersion: string;
  isCompliance: boolean;
  isSensitive: boolean;
  requiresExplicitConfirmation: boolean;
  invalidatesFields: string[];
  invalidatesCategories: FieldCategory[];
  validation: FieldAnswerValidationResult;
}

export interface PreparedActionRecord {
  actionId: string;
  idempotencyKey: string;
  userId: string;
  applicationId: string;
  questionnaireId: string;
  expectedRevision: number;
  rulesVersion: string;
  updates: PreparedAnswerUpdate[];
  createdAt: string;
  expiresAt: string;
  status: 'prepared' | 'confirmed' | 'expired' | 'cancelled' | 'conflict';
}

export type AnswerInterpretationStatus =
  | 'proposed'
  | 'ambiguous'
  | 'unsupported'
  | 'requires_clarification'
  | 'rejected_unallowed_field';

export interface InterpretedAnswerCandidate {
  fieldKey: string;
  proposedValue: string | boolean | null;
  sourceMessageId: string;
  interpretationStatus: AnswerInterpretationStatus;
  ambiguityReason: string | null;
  requiresConfirmation: true;
  validationIssues?: string[];
}

export interface CategoryCollectionStatus {
  categoryKey: FieldCategory;
  title: LocalizedCopy;
  totalApplicable: number;
  requiredCount: number;
  completedCount: number;
  missingCount: number;
  suggestedCount: number;
  conflictCount: number;
  invalidCount: number;
  unknownCount: number;
  confirmed: boolean;
  confirmationInvalidated: boolean;
  status: 'not_started' | 'in_progress' | 'needs_confirmation' | 'needs_attention' | 'completed' | 'pending_rules';
}
