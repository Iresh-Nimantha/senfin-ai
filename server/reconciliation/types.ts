import type { FieldCategory, FieldSensitivity } from '../../src/lib/onboarding/field-registry';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';

export const RECONCILIATION_RULES_VERSION = '2026.12.1';
export const NAME_PARSER_RULE_VERSION = '2026.12.1-lk-name';
export const NIC_DERIVATION_RULE_VERSION = '2026.12.1-lk-nic';
export const SMART_DEFAULTS_RULE_VERSION = '2026.12.1-defaults';
export const DEFAULT_REFERENCE_TIMEZONE = 'Asia/Colombo';

/**
 * Authoritative origin classification separating applicant identity, contact,
 * extracted document data, derived values, reference matches, and manual input.
 */
export type FieldOriginType =
  | 'authenticated_account'
  | 'verified_contact'
  | 'document_extracted'
  | 'ocr_candidate'
  | 'vision_candidate'
  | 'structured_ai_candidate'
  | 'deterministic_derivation'
  | 'approved_reference_data'
  | 'applicant_entered'
  | 'applicant_confirmed'
  | 'authorized_staff_correction';

/**
 * Unified reconciliation lifecycle state consumed by backend workflow, UI, and Phase 13.
 */
export type ReconciliationFieldStatus =
  | 'missing'
  | 'extracted'
  | 'suggested'
  | 'derived'
  | 'matched_reference'
  | 'partially_known'
  | 'uncertain'
  | 'conflicting'
  | 'invalid'
  | 'pending_rule_approval'
  | 'applicant_confirmed'
  | 'staff_corrected'
  | 'locked';

export type ConflictType =
  | 'name_mismatch'
  | 'initials_mismatch'
  | 'nic_number_mismatch'
  | 'date_of_birth_mismatch'
  | 'nic_derived_dob_mismatch'
  | 'address_mismatch'
  | 'bank_account_mismatch'
  | 'bank_branch_mismatch'
  | 'account_holder_mismatch'
  | 'tin_mismatch'
  | 'confirmed_value_vs_new_document'
  | 'source_reliability_conflict';

export type ConflictSeverity =
  | 'informational'
  | 'warning'
  | 'blocking'
  | 'requires_staff_review';

export type ConflictResolutionStatus =
  | 'unresolved'
  | 'resolved_by_applicant'
  | 'resolved_by_document_replacement'
  | 'resolved_by_staff'
  | 'superseded';

export type NameMatchOutcome =
  | 'exact_match'
  | 'normalized_match'
  | 'compatible_format'
  | 'possible_match'
  | 'conflicting'
  | 'insufficient_information';

export type AddressMatchOutcome =
  | 'exact_match'
  | 'normalized_match'
  | 'likely_same_location'
  | 'conflicting'
  | 'insufficient_information';

export interface ReconciliationCandidate {
  candidateId: string;
  fieldKey: string;
  value: string | null;
  normalizedValue: string | null;
  maskedValue: string | null;
  origin: FieldOriginType;
  sourceLabel: string;
  documentId: string | null;
  documentType: string | null;
  documentVersion: number | null;
  sourcePage: number | null;
  extractionMethod: string | null;
  dependencyGroup: string | null;
  isDerived: boolean;
  derivedFromFieldKey: string | null;
  isReferenceMatch: boolean;
  referenceVersion: string | null;
  validationStatus: 'valid' | 'invalid' | 'ambiguous' | 'unreadable' | 'pending_rule_approval';
  uncertaintyReasons: string[];
  observedAt: string;
  ruleVersion: string;
}

export interface FieldProvenanceRecord {
  fieldKey: string;
  origin: FieldOriginType;
  applicantPlainLabel: Record<SupportedLocale, string>;
  sourceDocumentId: string | null;
  sourceDocumentType: string | null;
  sourceDocumentVersion: number | null;
  sourcePage: number | null;
  extractionMethod: string | null;
  derivationRule: string | null;
  derivedFromFieldKeys: string[];
  referenceRegistryVersion: string | null;
  ruleVersion: string;
  recordedAt: string;
  actorUserId: string | null;
  actorRole: 'applicant' | 'system' | 'staff';
  confirmedAt: string | null;
  revision: number;
}

export interface FieldConflictRecord {
  conflictId: string;
  applicationId: string;
  fieldKey: string;
  categoryKey: FieldCategory;
  conflictType: ConflictType;
  severity: ConflictSeverity;
  resolutionStatus: ConflictResolutionStatus;
  explanation: Record<SupportedLocale, string>;
  /** Strictly masked or non-sensitive candidate summaries only. */
  maskedCandidates: Array<{
    candidateId: string;
    sourceLabel: string;
    origin: FieldOriginType;
    maskedValue: string;
    documentId: string | null;
    documentType: string | null;
  }>;
  /** Non-sensitive metadata safe for logs, telemetry, and agent summaries. */
  safeMetadata: {
    candidateCount: number;
    involvesConfirmedValue: boolean;
    involvesIdentityDocument: boolean;
    ruleVersion: string;
  };
  allowedResolutionActions: Array<
    'select_candidate' | 'enter_corrected_value' | 'replace_document' | 'request_staff_review' | 'acknowledge_info'
  >;
  detectedAt: string;
  resolvedAt: string | null;
  resolvedByUserId: string | null;
  resolvedByRole: 'applicant' | 'staff' | null;
  resolutionNote: string | null;
  revision: number;
}

export interface ConflictHistoryEntry {
  historyId: string;
  conflictId: string;
  applicationId: string;
  fieldKey: string;
  previousStatus: ConflictResolutionStatus;
  newStatus: ConflictResolutionStatus;
  actorUserId: string;
  actorRole: 'applicant' | 'staff';
  reason: string;
  ruleVersion: string;
  revision: number;
  occurredAt: string;
}

export interface DerivedFieldDependency {
  derivedFieldKey: string;
  dependsOnFieldKeys: string[];
  ruleVersion: string;
}

export interface RegistrationFieldState {
  fieldKey: string;
  categoryKey: FieldCategory;
  labels: Record<SupportedLocale, string>;
  sensitivity: FieldSensitivity;
  status: ReconciliationFieldStatus;
  /** Raw reconciled value strictly for owner-authorized UI review — NEVER log or send to RAG. */
  value: string | null;
  /** Safe masked value for chat, diagnostics, and generic summaries. */
  maskedValue: string | null;
  origin: FieldOriginType | null;
  applicantPlainOriginLabel: Record<SupportedLocale, string>;
  isRequired: boolean;
  isDerived: boolean;
  isSuggestedDefault: boolean;
  isConfirmed: boolean;
  isLocked: boolean;
  requiresExplicitConfirmation: boolean;
  allowAutoConfirm: false;
  canEdit: boolean;
  hasConflict: boolean;
  conflictIds: string[];
  validationIssues: string[];
  uncertaintyReasons: string[];
  pendingRuleApproval: boolean;
  provenance: FieldProvenanceRecord | null;
  candidates: ReconciliationCandidate[];
  dependsOnFieldKeys: string[];
  ruleVersion: string;
  revision: number;
}

export interface SmartDefaultSuggestion {
  fieldKey: string;
  categoryKey: FieldCategory;
  label: Record<SupportedLocale, string>;
  suggestedValue: string;
  maskedValue: string;
  origin: FieldOriginType;
  originLabel: Record<SupportedLocale, string>;
  reason: string;
  ruleVersion: string;
  requiresApplicantConfirmation: true;
  autoConfirmed: false;
  evidenceSummary: string;
  dependsOnFieldKeys: string[];
  isUncertain: boolean;
}

export interface BankReferenceRecord {
  bankId: string;
  bankCode: string;
  officialName: string;
  aliases: string[];
  accountLengthMin?: number;
  accountLengthMax?: number;
  approvalStatus: 'approved' | 'pending_approval';
  sourceCitation: string;
  registryVersion: string;
}

export interface BranchReferenceRecord {
  branchId: string;
  bankId: string;
  branchCode: string;
  officialName: string;
  aliases: string[];
  district?: string;
  approvalStatus: 'approved' | 'pending_approval';
  sourceCitation: string;
  registryVersion: string;
}

export interface ReferenceMatchResult<T> {
  status: 'exact_match' | 'alias_match' | 'normalized_match' | 'ambiguous_multiple' | 'unknown_preserved' | 'registry_pending_seed';
  matched: T | null;
  candidates: T[];
  inputValue: string;
  registryVersion: string;
  note: string;
}

export interface CategorySnapshotRecord {
  categoryKey: FieldCategory;
  revision: number;
  snapshotHash: string;
  confirmedAt: string;
  confirmedByUserId: string;
  fieldHashes: Record<string, string>;
  invalidatedAt: string | null;
  invalidationReason: string | null;
}

export interface CategoryInvalidationOutcome {
  categoryKey: FieldCategory;
  invalidated: boolean;
  previousHash: string;
  currentHash: string;
  changedMaterialFields: string[];
  reason: string | null;
}

export interface AdaptiveCollectionPlan {
  applicationId: string;
  generatedAt: string;
  rulesVersion: string;
  alreadyConfirmedFieldKeys: string[];
  prefilledForConfirmationFieldKeys: string[];
  missingRequiredFieldKeys: string[];
  conflictingFieldKeys: string[];
  uncertainFieldKeys: string[];
  pendingRuleApprovalFieldKeys: string[];
  categoriesNeedingConfirmation: FieldCategory[];
  blockedByConflicts: boolean;
  recommendedNextQuestions: Array<{
    fieldKey: string;
    categoryKey: FieldCategory;
    reason: 'missing' | 'unconfirmed_default' | 'conflict' | 'uncertain' | 'invalid';
    priority: number;
    promptLabel: string;
  }>;
}

export interface ReconciliationInput {
  applicationId: string;
  ownerUserId: string;
  applicationRevision: number;
  isApplicationEditable: boolean;
  authenticatedAccount?: {
    email?: string | null;
    displayName?: string | null;
    googleProfileName?: string | null;
  };
  verifiedContact?: {
    phoneVerified: boolean;
    phoneNumber?: string | null;
    verifiedAt?: string | null;
  };
  manualEntries?: Record<string, string | boolean | null | undefined>;
  confirmedFields?: Array<{
    fieldKey: string;
    value: string;
    confirmedAt: string;
    confirmedByUserId: string;
    origin?: FieldOriginType;
    revision?: number;
  }>;
  staffCorrections?: Array<{
    fieldKey: string;
    value: string;
    correctedAt: string;
    staffUserId: string;
    reason: string;
  }>;
  documentCandidates?: ReconciliationCandidate[];
  existingCategorySnapshots?: CategorySnapshotRecord[];
  bankReferenceRecords?: readonly BankReferenceRecord[];
  branchReferenceRecords?: readonly BranchReferenceRecord[];
  referenceDateIso?: string;
  referenceTimezone?: string;
}

export interface ReconciliationResult {
  applicationId: string;
  rulesVersion: string;
  evaluatedAt: string;
  applicationRevision: number;
  fields: RegistrationFieldState[];
  suggestedDefaults: SmartDefaultSuggestion[];
  conflicts: FieldConflictRecord[];
  provenance: FieldProvenanceRecord[];
  derivedDependencies: DerivedFieldDependency[];
  categoryInvalidations: CategoryInvalidationOutcome[];
  crossDocumentChecks: Array<{
    checkId: string;
    status: 'aligned' | 'compatible_review' | 'conflict' | 'insufficient_data';
    leftLabel: string;
    rightLabel: string;
    leftMasked: string | null;
    rightMasked: string | null;
    note: string;
  }>;
  collectionPlan: AdaptiveCollectionPlan;
  summary: {
    totalFields: number;
    confirmedCount: number;
    suggestedDefaultCount: number;
    conflictCount: number;
    blockingConflictCount: number;
    missingRequiredCount: number;
    pendingRuleApprovalCount: number;
    derivedAgeYears: number | null;
    derivedDob: string | null;
    bankRegistryStatus: 'approved_loaded' | 'pending_approved_seed';
  };
}
