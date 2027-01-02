import { z } from 'zod';
import { UI_STAGE_IDS } from '@/src/lib/validation/schemas';

/**
 * Strict allowlisted Generative UI component registry schemas.
 * The AI cannot render arbitrary HTML, scripts, or unregistered components.
 */
export const GENERATIVE_COMPONENT_TYPES = [
  'AuthenticationCard',
  'PhoneVerificationCard',
  'RegistrationStepper',
  'DocumentRequirementsCard',
  'DocumentUploadCard',
  'DocumentPreviewCard',
  'DocumentQualityCard',
  'ExtractionProgressCard',
  'ExtractedFieldsForm',
  'SmartDefaultsReviewCard',
  'FieldConflictCard',
  'MissingInformationForm',
  'CategoryConfirmationCard',
  'ApplicationSummaryCard',
  'ConsentCard',
  'SubmissionReadinessCard',
  'ApplicationStatusCard',
  'AdviserCard',
  'NotificationCard',
  'HumanMessageCard',
  'CorrectionRequestCard',
  'ErrorRecoveryCard',
  'DynamicQuestionnaireCard',
  'CategoryInformationCard',
  'ConditionalQuestionCard',
  'SearchableReferenceSelect',
  'AddressFormCard',
  'EmploymentInformationCard',
  'FinancialInformationCard',
  'TaxInformationCard',
  'ComplianceQuestionCard',
  'DraftRecoveryCard',
  'CategoryReviewCard',
  'ValidationSummaryCard',
  'ValidationIssueCard',
  'FieldCorrectionCard',
  'DocumentReplacementCard',
  'PendingProcessingCard',
  'StaffReviewRequiredCard',
  'ApplicationReadinessCard',
  'SubmissionSuccessCard',
  'BrokerMessageList',
  'BrokerReplyComposer',
  'ReplyPreviewCard',
  'ApplicationUpdateCard',
  'BrokerInformationCard',
  'UnreadMessagesCard',
  'NotificationPreferencesCard',
  'RealtimeConnectionIndicator',
  'CorrectionOverviewCard',
  'CorrectionItemCard',
  'CorrectionProgressCard',
  'TargetedFieldCorrectionForm',
  'AdditionalInformationForm',
  'ClarificationResponseCard',
  'CorrectionDiffCard',
  'CorrectionValidationCard',
  'CorrectionConsentCard',
  'CorrectionReadinessCard',
  'ResubmissionReviewCard',
  'ResubmissionSuccessCard',
  'SubmissionHistoryCard',
  'CorrectionRecoveryCard',
] as const;

export type GenerativeComponentType = (typeof GENERATIVE_COMPONENT_TYPES)[number];

export const AUTH_UI_STATES = [
  'guest',
  'google_sign_in',
  'loading',
  'failure',
  'authenticated',
  'session_expired',
] as const;

export const PHONE_UI_STATES = [
  'required',
  'otp_entry',
  'cooldown',
  'invalid_otp',
  'verified',
] as const;

export const DOCUMENT_PROCESSING_STAGES = [
  'uploading',
  'queued',
  'checking_quality',
  'extracting_text',
  'analyzing_ai',
  'comparing_evidence',
  'validating_fields',
  'saving_results',
  'completed',
  'partially_completed',
  'needs_review',
  'failed',
] as const;

export const VALUE_PROVENANCE_TYPES = [
  'extracted',
  'derived',
  'suggested',
  'manual',
  'confirmed',
] as const;

export const authenticationCardPropsSchema = z.object({
  state: z.enum(AUTH_UI_STATES),
  displayName: z.string().optional(),
  email: z.string().optional(),
  errorMessage: z.string().optional(),
  guestMessageCount: z.number().int().min(0).max(3).optional(),
  guestLimit: z.number().int().min(1).max(3).default(3),
});

export const phoneVerificationCardPropsSchema = z.object({
  state: z.enum(PHONE_UI_STATES),
  enteredPhone: z.string().optional(),
  verifiedPhone: z.string().optional(),
  resendCooldownSeconds: z.number().int().min(0).max(300).optional(),
  errorMessage: z.string().optional(),
});

export const registrationStepperPropsSchema = z.object({
  currentUiStage: z.enum(UI_STAGE_IDS),
  mappedDbStage: z.enum(['verify', 'complete', 'review']),
  status: z.enum(['active', 'paused']),
});

export const documentRequirementsCardPropsSchema = z.object({
  items: z.array(
    z.object({
      documentType: z.string(),
      title: z.string(),
      description: z.string(),
      required: z.boolean(),
      acceptedFormats: z.string(),
      maxSizeLabel: z.string(),
    }),
  ),
});

export const documentUploadCardPropsSchema = z.object({
  documentType: z.enum([
    'nic_front',
    'nic_back',
    'bank_statement',
    'address_proof',
    'tin_evidence',
    'selfie',
    'broker_requested',
  ]),
  title: z.string(),
  explanation: z.string(),
  acceptedFormats: z.string(),
  maxSizeLabel: z.string(),
  required: z.boolean(),
  uploadsEnabled: z.boolean().default(false),
  disabledReason: z.string().optional(),
  uploadProgress: z.number().min(0).max(100).optional(),
  state: z.enum(['idle', 'uploading', 'uploaded', 'error']).default('idle'),
  errorMessage: z.string().optional(),
});

export const documentPreviewCardPropsSchema = z.object({
  title: z.string(),
  documentType: z.string(),
  fileName: z.string(),
  sizeLabel: z.string(),
  uploadedAtLabel: z.string(),
  previewUrl: z.string().optional(),
});

export const documentQualityCardPropsSchema = z.object({
  documentTitle: z.string(),
  verdict: z.enum(['clear', 'needs_retake', 'unreadable']),
  checks: z.array(
    z.object({
      label: z.string(),
      passed: z.boolean(),
      note: z.string(),
    }),
  ),
});

export const extractionProgressCardPropsSchema = z.object({
  documentTitle: z.string(),
  stage: z.enum(DOCUMENT_PROCESSING_STAGES),
  note: z.string().optional(),
  isSyntheticPreview: z.boolean().default(false),
});

export const extractedFieldSchema = z.object({
  fieldKey: z.string(),
  label: z.string(),
  category: z.string(),
  value: z.string(),
  provenance: z.enum(VALUE_PROVENANCE_TYPES),
  sourceRef: z.string().optional(),
  required: z.boolean(),
  hasConflict: z.boolean().optional(),
});

export const extractedFieldsFormPropsSchema = z.object({
  title: z.string(),
  category: z.string(),
  fields: z.array(extractedFieldSchema),
  readOnly: z.boolean().default(false),
});

export const smartDefaultsReviewCardPropsSchema = z.object({
  items: z.array(
    z.object({
      fieldKey: z.string(),
      label: z.string(),
      value: z.string(),
      origin: z.enum([
        'extracted_nic',
        'verified_account',
        'calculated_dob',
        'bank_reference',
        'confirm_required',
      ]),
      isUncertain: z.boolean().optional(),
      confirmed: z.boolean().optional(),
    }),
  ),
  bankRegistryPending: z.boolean().optional(),
  language: z.enum(['en', 'si', 'ta']).optional(),
});

export const fieldConflictCardPropsSchema = z.object({
  fieldKey: z.string(),
  label: z.string(),
  severity: z.enum(['informational', 'warning', 'blocking', 'requires_staff_review']).optional(),
  candidates: z.array(
    z.object({
      source: z.string(),
      value: z.string(),
      evidenceRef: z.string().optional(),
    }),
  ),
});

export const missingInformationFormPropsSchema = z.object({
  title: z.string(),
  fields: z.array(
    z.object({
      fieldKey: z.string(),
      label: z.string(),
      inputType: z.enum(['text', 'select', 'boolean', 'date']),
      required: z.boolean(),
      options: z.array(z.string()).optional(),
      helperText: z.string().optional(),
    }),
  ),
});

export const categoryConfirmationCardPropsSchema = z.object({
  categoryKey: z.string(),
  title: z.string(),
  summaryItems: z.array(z.object({ label: z.string(), value: z.string() })),
  confirmed: z.boolean(),
  snapshotHashPrefix: z.string().optional(),
  invalidatedReason: z.string().optional(),
});

export const applicationSummaryCardPropsSchema = z.object({
  referenceLabel: z.string(),
  statusLabel: z.string(),
  sections: z.array(
    z.object({
      title: z.string(),
      complete: z.boolean(),
      note: z.string(),
    }),
  ),
});

export const consentCardPropsSchema = z.object({
  items: z.array(
    z.object({
      consentKey: z.string(),
      title: z.string(),
      description: z.string(),
      required: z.boolean(),
    }),
  ),
  submissionAllowed: z.boolean().default(false),
});

export const submissionReadinessCardPropsSchema = z.object({
  blockers: z.array(z.string()),
  readyItems: z.array(z.string()),
  canSubmit: z.boolean().default(false),
});

export const applicationStatusCardPropsSchema = z.object({
  applicationReference: z.string(),
  status: z.enum([
    'draft',
    'in_progress',
    'ready_for_review',
    'submitted',
    'under_review',
    'approved',
    'rejected',
    'withdrawn',
  ]),
  dbStage: z.enum(['verify', 'complete', 'review']),
  updatedAtLabel: z.string(),
  note: z.string().optional(),
});

export const adviserCardPropsSchema = z.object({
  name: z.string(),
  branch: z.string(),
  brokerCompany: z.string(),
  licenseRef: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
});

export const notificationCardPropsSchema = z.object({
  title: z.string(),
  body: z.string(),
  category: z.enum(['security', 'system', 'staff', 'status']),
  timestampLabel: z.string(),
});

export const humanMessageCardPropsSchema = z.object({
  senderName: z.string(),
  senderRole: z.string(),
  originalMessage: z.string(),
  sentAtLabel: z.string(),
});

export const correctionRequestCardPropsSchema = z.object({
  title: z.string(),
  requestedBy: z.string(),
  reason: z.string(),
  targetFieldLabel: z.string(),
  statusLabel: z.string(),
});

export const errorRecoveryCardPropsSchema = z.object({
  title: z.string(),
  message: z.string(),
  retryLabel: z.string().default('Retry'),
  canRetry: z.boolean().default(true),
});

const localizedTextSchema = z.object({
  en: z.string(),
  si: z.string(),
  ta: z.string(),
});

export const dynamicQuestionnaireCardPropsSchema = z.object({
  questionnaireId: z.string(),
  title: z.string(),
  description: z.string(),
  rulesVersion: z.string(),
  requiredTotal: z.number().int().min(0),
  requiredCompleted: z.number().int().min(0),
  missingCount: z.number().int().min(0),
  suggestedCount: z.number().int().min(0).default(0),
  percentage: z.number().min(0).max(100),
  isPreview: z.boolean().default(false),
  language: z.enum(['en', 'si', 'ta']).default('en'),
});

export const categoryInformationCardPropsSchema = z.object({
  categoryKey: z.string(),
  title: z.string(),
  completedCount: z.number().int().min(0),
  requiredCount: z.number().int().min(0),
  missingCount: z.number().int().min(0),
  status: z.enum([
    'not_started',
    'in_progress',
    'needs_confirmation',
    'needs_attention',
    'completed',
    'pending_rules',
  ]),
  confirmationInvalidated: z.boolean().default(false),
});

export const conditionalQuestionCardPropsSchema = z.object({
  fieldKey: z.string(),
  label: z.string(),
  reason: z.string(),
  inputType: z.enum(['text', 'textarea', 'select', 'radio', 'date']),
  options: z
    .array(
      z.object({
        value: z.string(),
        label: z.string(),
      }),
    )
    .optional(),
  required: z.boolean().default(true),
});

export const searchableReferenceSelectPropsSchema = z.object({
  fieldKey: z.string(),
  label: z.string(),
  parentLabel: z.string().optional(),
  approvalStatus: z.enum(['approved_loaded', 'pending_approved_seed']),
  options: z.array(z.object({ value: z.string(), label: z.string() })),
  selectedValue: z.string().optional(),
  notice: z.string().optional(),
});

export const addressFormCardPropsSchema = z.object({
  title: z.string(),
  residentialSummary: z.string().optional(),
  sameAsResidential: z.enum(['same', 'different', '']).default(''),
});

export const employmentInformationCardPropsSchema = z.object({
  title: z.string(),
  selectedStatus: z.string().default(''),
  employerOrBusinessLabel: z.string().optional(),
});

export const financialInformationCardPropsSchema = z.object({
  title: z.string(),
  sourceOfFunds: z.string().optional(),
  incomeBandsPending: z.boolean().default(true),
  notice: z.string().optional(),
});

export const taxInformationCardPropsSchema = z.object({
  title: z.string(),
  tinRulePending: z.boolean().default(true),
  taxResidencyOutsideSl: z.enum(['yes', 'no', '']).default(''),
  notice: z.string().optional(),
});

export const complianceQuestionCardPropsSchema = z.object({
  fieldKey: z.string(),
  title: z.string(),
  explanation: z.string(),
  questionVersion: z.string(),
  legalTextPendingSignoff: z.boolean().default(true),
  options: z.array(z.object({ value: z.string(), label: z.string() })),
});

export const draftRecoveryCardPropsSchema = z.object({
  savedAtLabel: z.string(),
  entryCount: z.number().int().min(0),
  rulesVersion: z.string(),
  isStale: z.boolean().default(false),
  stalenessNote: z.string().optional(),
});

export const categoryReviewCardPropsSchema = z.object({
  categoryKey: z.string(),
  title: localizedTextSchema.or(z.string()),
  items: z.array(
    z.object({
      label: z.string(),
      value: z.string(),
      sourceLabel: z.string(),
    }),
  ),
  confirmed: z.boolean().default(false),
  needsReconfirmation: z.boolean().default(false),
});

export const validationSummaryCardPropsSchema = z.object({
  blockingCount: z.number().int().min(0),
  warningCount: z.number().int().min(0),
  pendingCount: z.number().int().min(0),
  staffReviewCount: z.number().int().min(0),
  passedCount: z.number().int().min(0),
  rulesVersion: z.string(),
});

export const validationIssueCardPropsSchema = z.object({
  title: z.string(),
  message: z.string(),
  severity: z.enum([
    'informational',
    'warning',
    'blocking',
    'requires_staff_review',
    'pending',
    'system_unavailable',
  ]),
  categoryLabel: z.string(),
  actionLabel: z.string().optional(),
});

export const fieldCorrectionCardPropsSchema = z.object({
  fieldLabel: z.string(),
  reason: z.string(),
  currentMaskedValue: z.string().optional(),
  invalidationWarning: z.string().optional(),
});

export const documentReplacementCardPropsSchema = z.object({
  documentTitle: z.string(),
  reason: z.string(),
  preservesHistory: z.boolean().default(true),
  uploadsEnabled: z.boolean().default(false),
});

export const pendingProcessingCardPropsSchema = z.object({
  title: z.string(),
  note: z.string(),
  pendingJobsCount: z.number().int().min(0),
});

export const staffReviewRequiredCardPropsSchema = z.object({
  title: z.string(),
  reason: z.string(),
  categoryLabel: z.string(),
});

export const applicationReadinessCardPropsSchema = z.object({
  readinessState: z.enum([
    'incomplete',
    'processing',
    'blocked',
    'requires_review',
    'ready_for_final_review',
    'unavailable',
  ]),
  blockingCount: z.number().int().min(0),
  unconfirmedCategoriesCount: z.number().int().min(0),
  staffReviewCount: z.number().int().min(0),
  finalSubmissionEnabled: z.boolean().default(false),
});

export const brokerMessageListPropsSchema = z.object({
  messages: z.array(
    z.object({
      id: z.string(),
      senderName: z.string(),
      senderRole: z.enum([
        'applicant',
        'broker_staff',
        'investment_adviser',
        'compliance_officer',
        'system',
      ]),
      senderRoleLabel: z.string(),
      isHumanStaff: z.boolean().default(false),
      body: z.string(),
      sentAtLabel: z.string(),
      read: z.boolean().default(false),
      deliveryState: z.enum(['sending', 'sent', 'delivered', 'read', 'failed']).optional(),
    }),
  ),
  hasMore: z.boolean().default(false),
  emptyLabel: z.string().optional(),
});

export const brokerReplyComposerPropsSchema = z.object({
  recipientLabel: z.string(),
  placeholder: z.string().optional(),
  initialDraft: z.string().optional(),
  maxLength: z.number().int().min(100).max(5000).default(2000),
  disabled: z.boolean().default(false),
});

export const replyPreviewCardPropsSchema = z.object({
  recipientLabel: z.string(),
  draftMessage: z.string(),
  expiresAtLabel: z.string().optional(),
  sendingEnabled: z.boolean().default(false),
  disabledReason: z.string().optional(),
});

export const applicationUpdateCardPropsSchema = z.object({
  title: z.string(),
  summary: z.string(),
  statusLabel: z.string(),
  updatedAtLabel: z.string(),
  isFormalNotice: z.boolean().default(false),
});

export const brokerInformationCardPropsSchema = z.object({
  companyName: z.string().nullable(),
  branchName: z.string().nullable().optional(),
  officialPhone: z.string().nullable().optional(),
  officialEmail: z.string().nullable().optional(),
  supportNote: z.string().optional(),
  configured: z.boolean().default(false),
});

export const unreadMessagesCardPropsSchema = z.object({
  unreadMessagesCount: z.number().int().min(0),
  unreadNotificationsCount: z.number().int().min(0),
  latestSummary: z.string().optional(),
});

export const notificationPreferencesCardPropsSchema = z.object({
  inAppEnabled: z.boolean().default(true),
  brokerMessagesInApp: z.boolean().default(true),
  applicationUpdatesInApp: z.boolean().default(true),
  emailConfigured: z.boolean().default(false),
  smsConfigured: z.boolean().default(false),
  pushConfigured: z.boolean().default(false),
});

export const realtimeConnectionIndicatorPropsSchema = z.object({
  status: z.enum([
    'disconnected_unconfigured',
    'idle',
    'connecting',
    'connected',
    'reconnecting',
    'error',
    'disconnected',
  ]),
  lastSyncedLabel: z.string().optional(),
});

export const generativeUiBlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('AuthenticationCard'), props: authenticationCardPropsSchema }),
  z.object({ type: z.literal('PhoneVerificationCard'), props: phoneVerificationCardPropsSchema }),
  z.object({ type: z.literal('RegistrationStepper'), props: registrationStepperPropsSchema }),
  z.object({ type: z.literal('DocumentRequirementsCard'), props: documentRequirementsCardPropsSchema }),
  z.object({ type: z.literal('DocumentUploadCard'), props: documentUploadCardPropsSchema }),
  z.object({ type: z.literal('DocumentPreviewCard'), props: documentPreviewCardPropsSchema }),
  z.object({ type: z.literal('DocumentQualityCard'), props: documentQualityCardPropsSchema }),
  z.object({ type: z.literal('ExtractionProgressCard'), props: extractionProgressCardPropsSchema }),
  z.object({ type: z.literal('ExtractedFieldsForm'), props: extractedFieldsFormPropsSchema }),
  z.object({ type: z.literal('SmartDefaultsReviewCard'), props: smartDefaultsReviewCardPropsSchema }),
  z.object({ type: z.literal('FieldConflictCard'), props: fieldConflictCardPropsSchema }),
  z.object({ type: z.literal('MissingInformationForm'), props: missingInformationFormPropsSchema }),
  z.object({ type: z.literal('CategoryConfirmationCard'), props: categoryConfirmationCardPropsSchema }),
  z.object({ type: z.literal('ApplicationSummaryCard'), props: applicationSummaryCardPropsSchema }),
  z.object({ type: z.literal('ConsentCard'), props: consentCardPropsSchema }),
  z.object({ type: z.literal('SubmissionReadinessCard'), props: submissionReadinessCardPropsSchema }),
  z.object({ type: z.literal('ApplicationStatusCard'), props: applicationStatusCardPropsSchema }),
  z.object({ type: z.literal('AdviserCard'), props: adviserCardPropsSchema }),
  z.object({ type: z.literal('NotificationCard'), props: notificationCardPropsSchema }),
  z.object({ type: z.literal('HumanMessageCard'), props: humanMessageCardPropsSchema }),
  z.object({ type: z.literal('CorrectionRequestCard'), props: correctionRequestCardPropsSchema }),
  z.object({ type: z.literal('ErrorRecoveryCard'), props: errorRecoveryCardPropsSchema }),
  z.object({ type: z.literal('DynamicQuestionnaireCard'), props: dynamicQuestionnaireCardPropsSchema }),
  z.object({ type: z.literal('CategoryInformationCard'), props: categoryInformationCardPropsSchema }),
  z.object({ type: z.literal('ConditionalQuestionCard'), props: conditionalQuestionCardPropsSchema }),
  z.object({ type: z.literal('SearchableReferenceSelect'), props: searchableReferenceSelectPropsSchema }),
  z.object({ type: z.literal('AddressFormCard'), props: addressFormCardPropsSchema }),
  z.object({ type: z.literal('EmploymentInformationCard'), props: employmentInformationCardPropsSchema }),
  z.object({ type: z.literal('FinancialInformationCard'), props: financialInformationCardPropsSchema }),
  z.object({ type: z.literal('TaxInformationCard'), props: taxInformationCardPropsSchema }),
  z.object({ type: z.literal('ComplianceQuestionCard'), props: complianceQuestionCardPropsSchema }),
  z.object({ type: z.literal('DraftRecoveryCard'), props: draftRecoveryCardPropsSchema }),
  z.object({ type: z.literal('CategoryReviewCard'), props: categoryReviewCardPropsSchema }),
  z.object({ type: z.literal('ValidationSummaryCard'), props: validationSummaryCardPropsSchema }),
  z.object({ type: z.literal('ValidationIssueCard'), props: validationIssueCardPropsSchema }),
  z.object({ type: z.literal('FieldCorrectionCard'), props: fieldCorrectionCardPropsSchema }),
  z.object({ type: z.literal('DocumentReplacementCard'), props: documentReplacementCardPropsSchema }),
  z.object({ type: z.literal('PendingProcessingCard'), props: pendingProcessingCardPropsSchema }),
  z.object({ type: z.literal('StaffReviewRequiredCard'), props: staffReviewRequiredCardPropsSchema }),
  z.object({ type: z.literal('ApplicationReadinessCard'), props: applicationReadinessCardPropsSchema }),
  z.object({
    type: z.literal('SubmissionSuccessCard'),
    props: z.object({
      submissionReference: z.string().min(6).max(64),
      submittedAt: z.string().min(1),
      statusLabel: z.string().min(1),
      brokerDisplayName: z.string().min(1),
      assignedAdviserName: z.string().nullable().optional(),
      externalCdsNotice: z.string().min(1),
      snapshotHashPrefix: z.string().optional(),
      isPreview: z.boolean().default(false),
    }),
  }),
  z.object({ type: z.literal('BrokerMessageList'), props: brokerMessageListPropsSchema }),
  z.object({ type: z.literal('BrokerReplyComposer'), props: brokerReplyComposerPropsSchema }),
  z.object({ type: z.literal('ReplyPreviewCard'), props: replyPreviewCardPropsSchema }),
  z.object({ type: z.literal('ApplicationUpdateCard'), props: applicationUpdateCardPropsSchema }),
  z.object({ type: z.literal('BrokerInformationCard'), props: brokerInformationCardPropsSchema }),
  z.object({ type: z.literal('UnreadMessagesCard'), props: unreadMessagesCardPropsSchema }),
  z.object({ type: z.literal('NotificationPreferencesCard'), props: notificationPreferencesCardPropsSchema }),
  z.object({ type: z.literal('RealtimeConnectionIndicator'), props: realtimeConnectionIndicatorPropsSchema }),
  z.object({
    type: z.literal('CorrectionOverviewCard'),
    props: z.object({
      activeCount: z.number().int().min(0),
      explanation: z.string(),
      applicantPercent: z.number().min(0).max(100),
      brokerPercent: z.number().min(0).max(100),
    }),
  }),
  z.object({
    type: z.literal('CorrectionItemCard'),
    props: z.object({
      title: z.string(),
      itemTypeLabel: z.string(),
      categoryLabel: z.string(),
      reason: z.string(),
      statusLabel: z.string(),
      staffAccepted: z.boolean().optional(),
    }),
  }),
  z.object({
    type: z.literal('CorrectionProgressCard'),
    props: z.object({
      applicantCompleted: z.number().int().min(0),
      totalItems: z.number().int().min(0),
      pendingProcessing: z.number().int().min(0),
      staffAccepted: z.number().int().min(0),
    }),
  }),
  z.object({
    type: z.literal('TargetedFieldCorrectionForm'),
    props: z.object({
      fieldLabel: z.string(),
      previousMaskedValue: z.string(),
      proposedMaskedValue: z.string().optional(),
      reason: z.string(),
      lockedNote: z.string().optional(),
    }),
  }),
  z.object({
    type: z.literal('AdditionalInformationForm'),
    props: z.object({
      title: z.string(),
      explanation: z.string(),
      missingFieldsCount: z.number().int().min(0),
    }),
  }),
  z.object({
    type: z.literal('ClarificationResponseCard'),
    props: z.object({
      reason: z.string(),
      draftPreview: z.string().optional(),
      sent: z.boolean().optional(),
    }),
  }),
  z.object({
    type: z.literal('CorrectionDiffCard'),
    props: z.object({
      entries: z.array(
        z.object({
          fieldLabel: z.string(),
          previousMasked: z.string(),
          proposedMasked: z.string(),
          reason: z.string().optional(),
          needsReconfirmation: z.boolean().optional(),
        }),
      ),
    }),
  }),
  z.object({
    type: z.literal('CorrectionValidationCard'),
    props: z.object({
      blockingCount: z.number().int().min(0),
      warningCount: z.number().int().min(0),
      preservedCategoriesCount: z.number().int().min(0),
    }),
  }),
  z.object({
    type: z.literal('CorrectionConsentCard'),
    props: z.object({
      consentTitle: z.string(),
      requiresRenewal: z.boolean(),
      reason: z.string(),
    }),
  }),
  z.object({
    type: z.literal('CorrectionReadinessCard'),
    props: z.object({
      readinessState: z.string(),
      blockingItemsCount: z.number().int().min(0),
      reconfirmCount: z.number().int().min(0),
    }),
  }),
  z.object({
    type: z.literal('ResubmissionReviewCard'),
    props: z.object({
      changedFieldsCount: z.number().int().min(0),
      replacedDocsCount: z.number().int().min(0),
      clarificationsCount: z.number().int().min(0),
    }),
  }),
  z.object({
    type: z.literal('ResubmissionSuccessCard'),
    props: z.object({
      submissionReference: z.string(),
      version: z.number().int().min(1),
      originalReference: z.string(),
      brokerDisplayName: z.string(),
    }),
  }),
  z.object({
    type: z.literal('SubmissionHistoryCard'),
    props: z.object({
      versions: z.array(
        z.object({
          version: z.number().int().min(1),
          reference: z.string(),
          summary: z.string(),
          submittedAt: z.string(),
        }),
      ),
    }),
  }),
  z.object({
    type: z.literal('CorrectionRecoveryCard'),
    props: z.object({
      message: z.string(),
      savedItemsCount: z.number().int().min(0),
    }),
  }),
]);

export type GenerativeUiBlock = z.infer<typeof generativeUiBlockSchema>;

export function parseGenerativeUiBlock(raw: unknown): GenerativeUiBlock | null {
  const result = generativeUiBlockSchema.safeParse(raw);
  return result.success ? result.data : null;
}
