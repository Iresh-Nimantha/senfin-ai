import {
  AdviserCard,
  ApplicationStatusCard,
  ApplicationSummaryCard,
  AuthenticationCard,
  CategoryConfirmationCard,
  CorrectionRequestCard,
  DocumentPreviewCard,
  DocumentQualityCard,
  DocumentRequirementsCard,
  DocumentUploadCard,
  ErrorRecoveryCard,
  ExtractionProgressCard,
  FieldConflictCard,
  HumanMessageCard,
  NotificationCard,
  PhoneVerificationCard,
  RegistrationStepper,
  SubmissionReadinessCard,
} from '@/src/components/generative-ui/cards';
import {
  ConsentCard,
  ExtractedFieldsForm,
  MissingInformationForm,
} from '@/src/components/generative-ui/forms';
import {
  AddressFormCard,
  CategoryInformationCard,
  CategoryReviewCard,
  ComplianceQuestionCard,
  ConditionalQuestionCard,
  DraftRecoveryCard,
  DynamicQuestionnaireCard,
  EmploymentInformationCard,
  FinancialInformationCard,
  SearchableReferenceSelect,
  TaxInformationCard,
} from '@/src/components/questionnaire/QuestionnaireCards';
import { SmartDefaultsReviewCard } from '@/src/components/reconciliation/SmartDefaultsReviewCard';
import {
  ApplicationReadinessCard,
  DocumentReplacementCard,
  FieldCorrectionCard,
  PendingProcessingCard,
  StaffReviewRequiredCard,
  ValidationIssueCard,
  ValidationSummaryCard,
} from '@/src/components/validation/ValidationCards';
import { SubmissionSuccessCard } from '@/src/components/submission/SubmissionSuccessCard';
import {
  ApplicationUpdateCard,
  BrokerInformationCard,
  BrokerMessageList,
  BrokerReplyComposer,
  NotificationPreferencesCard,
  RealtimeConnectionIndicator,
  ReplyPreviewCard,
  UnreadMessagesCard,
} from '@/src/components/communication/CommunicationCards';
import {
  AdditionalInformationForm,
  ClarificationResponseCard,
  CorrectionConsentCard,
  CorrectionDiffCard,
  CorrectionItemCard,
  CorrectionOverviewCard,
  CorrectionProgressCard,
  CorrectionReadinessCard,
  CorrectionRecoveryCard,
  CorrectionValidationCard,
  ResubmissionReviewCard,
  ResubmissionSuccessCard,
  SubmissionHistoryCard,
  TargetedFieldCorrectionForm,
} from '@/src/components/corrections/CorrectionCards';
import {
  parseGenerativeUiBlock,
  type GenerativeUiBlock,
} from '@/src/lib/generative-ui/schemas';

/**
 * Strict allowlisted renderer for structured generative UI responses.
 * Unknown or invalid payloads fail closed to null — never arbitrary HTML or scripts.
 */
export function GenerativeUiRenderer({
  block,
  onAskAiToExplain,
  onRetry,
  onOpenQuestionnaire,
  onOpenReadiness,
  onOpenMessages,
  onOpenCorrections,
}: {
  block: unknown;
  onAskAiToExplain?: (text: string) => void;
  onRetry?: () => void;
  onOpenQuestionnaire?: () => void;
  onOpenReadiness?: () => void;
  onOpenMessages?: () => void;
  onOpenCorrections?: () => void;
}) {
  const parsed: GenerativeUiBlock | null = parseGenerativeUiBlock(block);
  if (!parsed) {
    return null;
  }

  switch (parsed.type) {
    case 'AuthenticationCard':
      return <AuthenticationCard {...parsed.props} />;
    case 'PhoneVerificationCard':
      return <PhoneVerificationCard {...parsed.props} />;
    case 'RegistrationStepper':
      return <RegistrationStepper {...parsed.props} />;
    case 'DocumentRequirementsCard':
      return <DocumentRequirementsCard {...parsed.props} />;
    case 'DocumentUploadCard':
      return <DocumentUploadCard {...parsed.props} />;
    case 'DocumentPreviewCard':
      return <DocumentPreviewCard {...parsed.props} />;
    case 'DocumentQualityCard':
      return <DocumentQualityCard {...parsed.props} />;
    case 'ExtractionProgressCard':
      return <ExtractionProgressCard {...parsed.props} />;
    case 'ExtractedFieldsForm':
      return <ExtractedFieldsForm {...parsed.props} />;
    case 'SmartDefaultsReviewCard':
      return <SmartDefaultsReviewCard {...parsed.props} />;
    case 'FieldConflictCard':
      return <FieldConflictCard {...parsed.props} />;
    case 'MissingInformationForm':
      return <MissingInformationForm {...parsed.props} />;
    case 'CategoryConfirmationCard':
      return <CategoryConfirmationCard {...parsed.props} />;
    case 'ApplicationSummaryCard':
      return <ApplicationSummaryCard {...parsed.props} />;
    case 'ConsentCard':
      return <ConsentCard {...parsed.props} />;
    case 'SubmissionReadinessCard':
      return <SubmissionReadinessCard {...parsed.props} />;
    case 'ApplicationStatusCard':
      return <ApplicationStatusCard {...parsed.props} />;
    case 'AdviserCard':
      return <AdviserCard {...parsed.props} />;
    case 'NotificationCard':
      return <NotificationCard {...parsed.props} />;
    case 'HumanMessageCard':
      return (
        <HumanMessageCard
          {...parsed.props}
          onAskAiToExplain={onAskAiToExplain}
        />
      );
    case 'CorrectionRequestCard':
      return <CorrectionRequestCard {...parsed.props} />;
    case 'ErrorRecoveryCard':
      return <ErrorRecoveryCard {...parsed.props} onRetry={onRetry} />;
    case 'DynamicQuestionnaireCard':
      return (
        <DynamicQuestionnaireCard
          {...parsed.props}
          onOpenQuestionnaire={onOpenQuestionnaire}
        />
      );
    case 'CategoryInformationCard':
      return <CategoryInformationCard {...parsed.props} />;
    case 'ConditionalQuestionCard':
      return <ConditionalQuestionCard {...parsed.props} />;
    case 'SearchableReferenceSelect':
      return <SearchableReferenceSelect {...parsed.props} />;
    case 'AddressFormCard':
      return <AddressFormCard {...parsed.props} />;
    case 'EmploymentInformationCard':
      return <EmploymentInformationCard {...parsed.props} />;
    case 'FinancialInformationCard':
      return <FinancialInformationCard {...parsed.props} />;
    case 'TaxInformationCard':
      return <TaxInformationCard {...parsed.props} />;
    case 'ComplianceQuestionCard':
      return <ComplianceQuestionCard {...parsed.props} />;
    case 'DraftRecoveryCard':
      return (
        <DraftRecoveryCard
          {...parsed.props}
          onResumeDraft={onOpenQuestionnaire}
        />
      );
    case 'CategoryReviewCard':
      return <CategoryReviewCard {...parsed.props} />;
    case 'ValidationSummaryCard':
      return <ValidationSummaryCard {...parsed.props} onRunValidation={onOpenReadiness} />;
    case 'ValidationIssueCard':
      return <ValidationIssueCard {...parsed.props} onAction={onOpenReadiness} />;
    case 'FieldCorrectionCard':
      return <FieldCorrectionCard {...parsed.props} onOpenCorrection={onOpenQuestionnaire} />;
    case 'DocumentReplacementCard':
      return <DocumentReplacementCard {...parsed.props} />;
    case 'PendingProcessingCard':
      return <PendingProcessingCard {...parsed.props} />;
    case 'StaffReviewRequiredCard':
      return <StaffReviewRequiredCard {...parsed.props} />;
    case 'ApplicationReadinessCard':
      return <ApplicationReadinessCard {...parsed.props} onOpenReadiness={onOpenReadiness} />;
    case 'SubmissionSuccessCard':
      return <SubmissionSuccessCard {...parsed.props} />;
    case 'BrokerMessageList':
      return <BrokerMessageList {...parsed.props} onAskAiToExplain={onAskAiToExplain} />;
    case 'BrokerReplyComposer':
      return <BrokerReplyComposer {...parsed.props} />;
    case 'ReplyPreviewCard':
      return <ReplyPreviewCard {...parsed.props} />;
    case 'ApplicationUpdateCard':
      return <ApplicationUpdateCard {...parsed.props} />;
    case 'BrokerInformationCard':
      return <BrokerInformationCard {...parsed.props} />;
    case 'UnreadMessagesCard':
      return <UnreadMessagesCard {...parsed.props} onOpenMessages={onOpenMessages} />;
    case 'NotificationPreferencesCard':
      return <NotificationPreferencesCard {...parsed.props} />;
    case 'RealtimeConnectionIndicator':
      return <RealtimeConnectionIndicator {...parsed.props} />;
    case 'CorrectionOverviewCard':
      return <CorrectionOverviewCard {...parsed.props} onOpenCorrections={onOpenCorrections} />;
    case 'CorrectionItemCard':
      return <CorrectionItemCard {...parsed.props} />;
    case 'CorrectionProgressCard':
      return <CorrectionProgressCard {...parsed.props} />;
    case 'TargetedFieldCorrectionForm':
      return <TargetedFieldCorrectionForm {...parsed.props} onOpenCorrections={onOpenCorrections} />;
    case 'AdditionalInformationForm':
      return <AdditionalInformationForm {...parsed.props} onOpenCorrections={onOpenCorrections} />;
    case 'ClarificationResponseCard':
      return <ClarificationResponseCard {...parsed.props} />;
    case 'CorrectionDiffCard':
      return <CorrectionDiffCard {...parsed.props} />;
    case 'CorrectionValidationCard':
      return <CorrectionValidationCard {...parsed.props} />;
    case 'CorrectionConsentCard':
      return <CorrectionConsentCard {...parsed.props} />;
    case 'CorrectionReadinessCard':
      return <CorrectionReadinessCard {...parsed.props} onOpenCorrections={onOpenCorrections} />;
    case 'ResubmissionReviewCard':
      return <ResubmissionReviewCard {...parsed.props} onOpenCorrections={onOpenCorrections} />;
    case 'ResubmissionSuccessCard':
      return <ResubmissionSuccessCard {...parsed.props} />;
    case 'SubmissionHistoryCard':
      return <SubmissionHistoryCard {...parsed.props} />;
    case 'CorrectionRecoveryCard':
      return <CorrectionRecoveryCard {...parsed.props} onResume={onOpenCorrections} />;
  }
}
