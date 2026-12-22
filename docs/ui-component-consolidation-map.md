# UI Component Consolidation Map (63 → 12)

Authoritative source: `src/components/generative-ui/consolidated/mapping.ts`  
Verification: `tests/phase19.test.ts` asserts that **every single one of the 63** legacy component types in `src/lib/generative-ui/fixtures.ts` resolves cleanly to one of the **12** consolidated families (`0` unmapped, **81% surface reduction**). All legacy schemas remain intact in `src/lib/generative-ui/registry` for 100% backward compatibility with persisted chat messages.

## The 12 Consolidated Component Families

| # | Family ID | Responsibility |
| --- | --- | --- |
| 1 | `ActionSuggestions` | Contextual AI follow-ups and allowlisted next actions (implemented at `src/components/generative-ui/consolidated/ActionSuggestions.tsx`). |
| 2 | `AuthenticationCard` | Google sign-in and guest-to-account transition. |
| 3 | `PhoneVerificationCard` | Sri Lankan mobile number normalization and OTP verification. |
| 4 | `RegistrationProgress` | Compact contextual 5-stage progress shown only during active registration. |
| 5 | `DocumentCollectionCard` | Upload, camera, preview, quality feedback, processing status, and replacement. |
| 6 | `IdentityCaptureCard` | Selfie capture, quality checks, probabilistic screening, and human video referral. |
| 7 | `InformationReviewCard` | Extracted details, smart defaults, diffs, conflicts, editing, and confirmation. |
| 8 | `AdaptiveQuestionCard` | Missing information, conditional questions, reference selects, and declarations. |
| 9 | `FinalReviewCard` | Complete application summary and automatic readiness state before submission. |
| 10 | `ConsentSubmissionCard` | Approved legal agreement text, explicit acceptance, and atomic submission. |
| 11 | `ApplicationUpdateCard` | Status updates, receipts, broker/adviser messages, notifications, and correction requests. |
| 12 | `RecoveryCard` | Errors, pending processing, retries, connection state, and human assistance. |

## Complete Legacy-to-Consolidated Mapping (63 Types)

| Legacy Component Type | Consolidated Family |
| --- | --- |
| `AuthenticationCard` | `AuthenticationCard` |
| `PhoneVerificationCard` | `PhoneVerificationCard` |
| `RegistrationStepper` | `RegistrationProgress` |
| `CorrectionProgressCard` | `RegistrationProgress` |
| `DocumentRequirementsCard` | `DocumentCollectionCard` |
| `DocumentUploadCard` | `DocumentCollectionCard` |
| `DocumentPreviewCard` | `DocumentCollectionCard` |
| `DocumentQualityCard` | `DocumentCollectionCard` |
| `DocumentReplacementCard` | `DocumentCollectionCard` |
| `ExtractionProgressCard` | `DocumentCollectionCard` |
| `ExtractedFieldsForm` | `InformationReviewCard` |
| `FieldConflictCard` | `InformationReviewCard` |
| `SmartDefaultsReviewCard` | `InformationReviewCard` |
| `CategoryInformationCard` | `InformationReviewCard` |
| `CategoryReviewCard` | `InformationReviewCard` |
| `CategoryConfirmationCard` | `InformationReviewCard` |
| `CorrectionDiffCard` | `InformationReviewCard` |
| `FieldCorrectionCard` | `InformationReviewCard` |
| `TargetedFieldCorrectionForm` | `InformationReviewCard` |
| `CorrectionItemCard` | `InformationReviewCard` |
| `CorrectionOverviewCard` | `InformationReviewCard` |
| `ClarificationResponseCard` | `InformationReviewCard` |
| `DynamicQuestionnaireCard` | `AdaptiveQuestionCard` |
| `ConditionalQuestionCard` | `AdaptiveQuestionCard` |
| `ComplianceQuestionCard` | `AdaptiveQuestionCard` |
| `AdditionalInformationForm` | `AdaptiveQuestionCard` |
| `MissingInformationForm` | `AdaptiveQuestionCard` |
| `AddressFormCard` | `AdaptiveQuestionCard` |
| `EmploymentInformationCard` | `AdaptiveQuestionCard` |
| `FinancialInformationCard` | `AdaptiveQuestionCard` |
| `TaxInformationCard` | `AdaptiveQuestionCard` |
| `SearchableReferenceSelect` | `AdaptiveQuestionCard` |
| `ApplicationSummaryCard` | `FinalReviewCard` |
| `ApplicationReadinessCard` | `FinalReviewCard` |
| `SubmissionReadinessCard` | `FinalReviewCard` |
| `ValidationSummaryCard` | `FinalReviewCard` |
| `ValidationIssueCard` | `FinalReviewCard` |
| `CorrectionReadinessCard` | `FinalReviewCard` |
| `CorrectionValidationCard` | `FinalReviewCard` |
| `ResubmissionReviewCard` | `FinalReviewCard` |
| `ConsentCard` | `ConsentSubmissionCard` |
| `CorrectionConsentCard` | `ConsentSubmissionCard` |
| `ApplicationStatusCard` | `ApplicationUpdateCard` |
| `ApplicationUpdateCard` | `ApplicationUpdateCard` |
| `SubmissionSuccessCard` | `ApplicationUpdateCard` |
| `SubmissionHistoryCard` | `ApplicationUpdateCard` |
| `ResubmissionSuccessCard` | `ApplicationUpdateCard` |
| `BrokerInformationCard` | `ApplicationUpdateCard` |
| `AdviserCard` | `ApplicationUpdateCard` |
| `BrokerMessageList` | `ApplicationUpdateCard` |
| `BrokerReplyComposer` | `ApplicationUpdateCard` |
| `ReplyPreviewCard` | `ApplicationUpdateCard` |
| `UnreadMessagesCard` | `ApplicationUpdateCard` |
| `HumanMessageCard` | `ApplicationUpdateCard` |
| `NotificationCard` | `ApplicationUpdateCard` |
| `NotificationPreferencesCard` | `ApplicationUpdateCard` |
| `CorrectionRequestCard` | `ApplicationUpdateCard` |
| `PendingProcessingCard` | `RecoveryCard` |
| `StaffReviewRequiredCard` | `RecoveryCard` |
| `ErrorRecoveryCard` | `RecoveryCard` |
| `CorrectionRecoveryCard` | `RecoveryCard` |
| `DraftRecoveryCard` | `RecoveryCard` |
| `RealtimeConnectionIndicator` | `RecoveryCard` |
