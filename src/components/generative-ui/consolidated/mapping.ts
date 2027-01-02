/**
 * Phase 19 UI Component Consolidation Map
 * Maps all 63 legacy typed Generative UI component schemas to the 12 reusable
 * chat-first component families while keeping 100% backward compatibility with
 * persisted message histories.
 */
export type ConsolidatedFamilyId =
  | 'ActionSuggestions'
  | 'AuthenticationCard'
  | 'PhoneVerificationCard'
  | 'RegistrationProgress'
  | 'DocumentCollectionCard'
  | 'IdentityCaptureCard'
  | 'InformationReviewCard'
  | 'AdaptiveQuestionCard'
  | 'FinalReviewCard'
  | 'ConsentSubmissionCard'
  | 'ApplicationUpdateCard'
  | 'RecoveryCard';

export const CONSOLIDATED_FAMILIES: Record<
  ConsolidatedFamilyId,
  { title: string; responsibility: string }
> = {
  ActionSuggestions: {
    title: 'Action Suggestions',
    responsibility: 'Contextual AI follow-ups and allowlisted next actions.',
  },
  AuthenticationCard: {
    title: 'Authentication Card',
    responsibility: 'Google sign-in and guest-to-account transition.',
  },
  PhoneVerificationCard: {
    title: 'Phone Verification Card',
    responsibility: 'Sri Lankan mobile number normalization and OTP verification.',
  },
  RegistrationProgress: {
    title: 'Registration Progress',
    responsibility: 'Compact contextual 5-stage progress shown only during active registration.',
  },
  DocumentCollectionCard: {
    title: 'Document Collection Card',
    responsibility: 'Upload, camera, preview, quality feedback, processing status, and replacement.',
  },
  IdentityCaptureCard: {
    title: 'Identity Capture Card',
    responsibility: 'Selfie capture, quality checks, probabilistic screening, and human video referral.',
  },
  InformationReviewCard: {
    title: 'Information Review Card',
    responsibility: 'Extracted details, smart defaults, diffs, conflicts, editing, and confirmation.',
  },
  AdaptiveQuestionCard: {
    title: 'Adaptive Question Card',
    responsibility: 'Missing information, conditional questions, reference selects, and declarations.',
  },
  FinalReviewCard: {
    title: 'Final Review Card',
    responsibility: 'Complete application summary and automatic readiness state before submission.',
  },
  ConsentSubmissionCard: {
    title: 'Consent & Submission Card',
    responsibility: 'Approved legal agreement text, explicit acceptance, and atomic submission.',
  },
  ApplicationUpdateCard: {
    title: 'Application Update Card',
    responsibility: 'Status updates, receipts, broker/adviser messages, notifications, and correction requests.',
  },
  RecoveryCard: {
    title: 'Recovery Card',
    responsibility: 'Errors, pending processing, retries, connection state, and human assistance.',
  },
};

export const LEGACY_TO_CONSOLIDATED_FAMILY: Record<string, ConsolidatedFamilyId> = {
  // Authentication & contact
  AuthenticationCard: 'AuthenticationCard',
  PhoneVerificationCard: 'PhoneVerificationCard',

  // Contextual progress
  RegistrationStepper: 'RegistrationProgress',
  CorrectionProgressCard: 'RegistrationProgress',

  // Documents & identity capture
  DocumentRequirementsCard: 'DocumentCollectionCard',
  DocumentUploadCard: 'DocumentCollectionCard',
  DocumentPreviewCard: 'DocumentCollectionCard',
  DocumentQualityCard: 'DocumentCollectionCard',
  DocumentReplacementCard: 'DocumentCollectionCard',
  ExtractionProgressCard: 'DocumentCollectionCard',
  ExtractedFieldsForm: 'InformationReviewCard',
  FieldConflictCard: 'InformationReviewCard',

  // Information review & diffs
  SmartDefaultsReviewCard: 'InformationReviewCard',
  CategoryInformationCard: 'InformationReviewCard',
  CategoryReviewCard: 'InformationReviewCard',
  CategoryConfirmationCard: 'InformationReviewCard',
  CorrectionDiffCard: 'InformationReviewCard',
  FieldCorrectionCard: 'InformationReviewCard',
  TargetedFieldCorrectionForm: 'InformationReviewCard',
  CorrectionItemCard: 'InformationReviewCard',
  CorrectionOverviewCard: 'InformationReviewCard',
  ClarificationResponseCard: 'InformationReviewCard',

  // Adaptive questions & declarations
  DynamicQuestionnaireCard: 'AdaptiveQuestionCard',
  ConditionalQuestionCard: 'AdaptiveQuestionCard',
  ComplianceQuestionCard: 'AdaptiveQuestionCard',
  AdditionalInformationForm: 'AdaptiveQuestionCard',
  MissingInformationForm: 'AdaptiveQuestionCard',
  AddressFormCard: 'AdaptiveQuestionCard',
  EmploymentInformationCard: 'AdaptiveQuestionCard',
  FinancialInformationCard: 'AdaptiveQuestionCard',
  TaxInformationCard: 'AdaptiveQuestionCard',
  SearchableReferenceSelect: 'AdaptiveQuestionCard',

  // Final review & readiness
  ApplicationSummaryCard: 'FinalReviewCard',
  ApplicationReadinessCard: 'FinalReviewCard',
  SubmissionReadinessCard: 'FinalReviewCard',
  ValidationSummaryCard: 'FinalReviewCard',
  ValidationIssueCard: 'FinalReviewCard',
  CorrectionReadinessCard: 'FinalReviewCard',
  CorrectionValidationCard: 'FinalReviewCard',
  ResubmissionReviewCard: 'FinalReviewCard',

  // Consent & submission
  ConsentCard: 'ConsentSubmissionCard',
  CorrectionConsentCard: 'ConsentSubmissionCard',

  // Application updates, receipts, broker communication & notifications
  ApplicationStatusCard: 'ApplicationUpdateCard',
  ApplicationUpdateCard: 'ApplicationUpdateCard',
  SubmissionSuccessCard: 'ApplicationUpdateCard',
  SubmissionHistoryCard: 'ApplicationUpdateCard',
  ResubmissionSuccessCard: 'ApplicationUpdateCard',
  BrokerInformationCard: 'ApplicationUpdateCard',
  AdviserCard: 'ApplicationUpdateCard',
  BrokerMessageList: 'ApplicationUpdateCard',
  BrokerReplyComposer: 'ApplicationUpdateCard',
  ReplyPreviewCard: 'ApplicationUpdateCard',
  UnreadMessagesCard: 'ApplicationUpdateCard',
  HumanMessageCard: 'ApplicationUpdateCard',
  NotificationCard: 'ApplicationUpdateCard',
  NotificationPreferencesCard: 'ApplicationUpdateCard',
  CorrectionRequestCard: 'ApplicationUpdateCard',

  // Recovery, pending & system states
  PendingProcessingCard: 'RecoveryCard',
  StaffReviewRequiredCard: 'RecoveryCard',
  ErrorRecoveryCard: 'RecoveryCard',
  CorrectionRecoveryCard: 'RecoveryCard',
  DraftRecoveryCard: 'RecoveryCard',
  RealtimeConnectionIndicator: 'RecoveryCard',
};

export function resolveConsolidatedFamily(legacyType: string): ConsolidatedFamilyId | null {
  return LEGACY_TO_CONSOLIDATED_FAMILY[legacyType] ?? null;
}

export function getConsolidationStats(): {
  legacyCount: number;
  familyCount: number;
  reductionPercent: number;
} {
  const legacyCount = Object.keys(LEGACY_TO_CONSOLIDATED_FAMILY).length;
  const familyCount = Object.keys(CONSOLIDATED_FAMILIES).length;
  const reductionPercent = Math.round(((legacyCount - familyCount) / legacyCount) * 100);
  return { legacyCount, familyCount, reductionPercent };
}
