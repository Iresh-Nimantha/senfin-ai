import type { GenerativeUiBlock } from '@/src/lib/generative-ui/schemas';

/**
 * Clearly labeled SYNTHETIC preview fixtures for isolated component testing
 * and the Settings -> UI Component Gallery. Never used as production applicant data.
 */
export const SYNTHETIC_UI_GALLERY_FIXTURES: Array<{
  label: string;
  block: GenerativeUiBlock;
}> = [
  {
    label: 'AuthenticationCard (guest)',
    block: {
      type: 'AuthenticationCard',
      props: { state: 'guest', guestMessageCount: 1, guestLimit: 3 },
    },
  },
  {
    label: 'PhoneVerificationCard (OTP entry)',
    block: {
      type: 'PhoneVerificationCard',
      props: { state: 'otp_entry', enteredPhone: '+94 77 ••• ••42' },
    },
  },
  {
    label: 'RegistrationStepper',
    block: {
      type: 'RegistrationStepper',
      props: { currentUiStage: 'document_collection', mappedDbStage: 'verify', status: 'active' },
    },
  },
  {
    label: 'DocumentRequirementsCard',
    block: {
      type: 'DocumentRequirementsCard',
      props: {
        items: [
          {
            documentType: 'nic_front',
            title: 'NIC front',
            description: 'Clear full-color capture of the front side.',
            required: true,
            acceptedFormats: 'PDF, JPG, PNG',
            maxSizeLabel: '10 MB',
          },
          {
            documentType: 'address_proof',
            title: 'Proof of address',
            description: 'Required if residential address differs from NIC.',
            required: false,
            acceptedFormats: 'PDF, JPG, PNG',
            maxSizeLabel: '10 MB',
          },
        ],
      },
    },
  },
  {
    label: 'DocumentUploadCard (gated)',
    block: {
      type: 'DocumentUploadCard',
      props: {
        documentType: 'nic_front',
        title: 'NIC front (synthetic preview)',
        explanation: 'Upload will activate after Supabase RLS and storage verification.',
        acceptedFormats: 'PDF, JPG, PNG',
        maxSizeLabel: '10 MB',
        required: true,
        uploadsEnabled: false,
        state: 'idle',
      },
    },
  },
  {
    label: 'DocumentPreviewCard',
    block: {
      type: 'DocumentPreviewCard',
      props: {
        title: 'Sample NIC front',
        documentType: 'nic_front',
        fileName: 'sample-nic-preview.png',
        sizeLabel: '420 KB',
        uploadedAtLabel: 'Synthetic fixture',
      },
    },
  },
  {
    label: 'DocumentQualityCard',
    block: {
      type: 'DocumentQualityCard',
      props: {
        documentTitle: 'Sample address proof',
        verdict: 'needs_retake',
        checks: [
          { label: 'Corners visible', passed: true, note: 'All four corners detected.' },
          { label: 'Glare check', passed: false, note: 'Top-right text obscured by reflection.' },
        ],
      },
    },
  },
  {
    label: 'ExtractionProgressCard',
    block: {
      type: 'ExtractionProgressCard',
      props: {
        documentTitle: 'Sample bank confirmation',
        stage: 'comparing_evidence',
        isSyntheticPreview: true,
      },
    },
  },
  {
    label: 'ExtractedFieldsForm',
    block: {
      type: 'ExtractedFieldsForm',
      props: {
        title: 'Personal details (synthetic preview)',
        category: 'Personal',
        readOnly: false,
        fields: [
          {
            fieldKey: 'sample_legal_name',
            label: 'Full legal name',
            category: 'personal',
            value: 'Sample Applicant Name',
            provenance: 'suggested',
            sourceRef: 'sample-nic-preview.png',
            required: true,
          },
          {
            fieldKey: 'sample_city',
            label: 'City',
            category: 'residential_address',
            value: 'Colombo',
            provenance: 'extracted',
            sourceRef: 'sample-proof.pdf',
            required: true,
            hasConflict: true,
          },
        ],
      },
    },
  },
  {
    label: 'SmartDefaultsReviewCard',
    block: {
      type: 'SmartDefaultsReviewCard',
      props: {
        bankRegistryPending: true,
        items: [
          {
            fieldKey: 'name_with_initials',
            label: 'Name with initials (sample)',
            value: 'S. A. Perera',
            origin: 'extracted_nic',
            isUncertain: false,
          },
          {
            fieldKey: 'verified_phone_number',
            label: 'Verified mobile number (sample)',
            value: '+94 ••• ••67',
            origin: 'verified_account',
            isUncertain: false,
          },
        ],
      },
    },
  },
  {
    label: 'FieldConflictCard',
    block: {
      type: 'FieldConflictCard',
      props: {
        fieldKey: 'sample_city',
        label: 'Residential city',
        candidates: [
          { source: 'OCR engine (sample)', value: 'Colombo 07' },
          { source: 'Vision model (sample)', value: 'Colombo 03' },
        ],
      },
    },
  },
  {
    label: 'MissingInformationForm',
    block: {
      type: 'MissingInformationForm',
      props: {
        title: 'Employment details (synthetic preview)',
        fields: [
          {
            fieldKey: 'sample_employment',
            label: 'Employment status',
            inputType: 'select',
            required: true,
            options: ['Employed', 'Self-employed', 'Student', 'Retired', 'Other'],
          },
          {
            fieldKey: 'sample_correspondence',
            label: 'Use residential address for correspondence',
            inputType: 'boolean',
            required: false,
          },
        ],
      },
    },
  },
  {
    label: 'CategoryConfirmationCard',
    block: {
      type: 'CategoryConfirmationCard',
      props: {
        categoryKey: 'contact',
        title: 'Contact information (synthetic preview)',
        summaryItems: [
          { label: 'Email', value: 'sample@example.invalid' },
          { label: 'Phone status', value: 'Not verified' },
        ],
        confirmed: false,
      },
    },
  },
  {
    label: 'ApplicationSummaryCard',
    block: {
      type: 'ApplicationSummaryCard',
      props: {
        referenceLabel: 'Sample Draft Reference',
        statusLabel: 'draft (synthetic)',
        sections: [
          { title: 'Identity & contact', complete: true, note: 'Preview complete' },
          { title: 'Documents & extraction', complete: false, note: 'Awaiting security gate' },
        ],
      },
    },
  },
  {
    label: 'ConsentCard (never auto-checked)',
    block: {
      type: 'ConsentCard',
      props: {
        items: [
          {
            consentKey: 'sample_terms',
            title: 'CDS terms & privacy notice',
            description: 'I confirm I have read the terms and acknowledge my data rights.',
            required: true,
          },
          {
            consentKey: 'sample_accuracy',
            title: 'Declaration of accuracy',
            description: 'I confirm the details provided are true and complete.',
            required: true,
          },
        ],
        submissionAllowed: false,
      },
    },
  },
  {
    label: 'SubmissionReadinessCard',
    block: {
      type: 'SubmissionReadinessCard',
      props: {
        readyItems: ['UI form schemas validated'],
        blockers: ['Database RLS remediation pending verification'],
        canSubmit: false,
      },
    },
  },
  {
    label: 'ApplicationStatusCard',
    block: {
      type: 'ApplicationStatusCard',
      props: {
        applicationReference: 'SAMPLE-REF-000',
        status: 'draft',
        dbStage: 'verify',
        updatedAtLabel: 'Synthetic fixture',
      },
    },
  },
  {
    label: 'AdviserCard',
    block: {
      type: 'AdviserCard',
      props: {
        name: 'Sample Adviser Name',
        branch: 'Colombo Head Office (sample)',
        brokerCompany: 'Senfin Broker Partner (placeholder)',
        licenseRef: 'LIC-SAMPLE',
      },
    },
  },
  {
    label: 'NotificationCard',
    block: {
      type: 'NotificationCard',
      props: {
        title: 'Security gate active',
        body: 'Uploads and submissions remain disabled until staging verification signs off.',
        category: 'security',
        timestampLabel: 'Phase 03',
      },
    },
  },
  {
    label: 'HumanMessageCard',
    block: {
      type: 'HumanMessageCard',
      props: {
        senderName: 'Sample Staff Member',
        senderRole: 'Compliance Officer',
        originalMessage: 'Please upload a clearer photo of the back of your NIC once uploads are enabled.',
        sentAtLabel: 'Synthetic sample',
      },
    },
  },
  {
    label: 'CorrectionRequestCard',
    block: {
      type: 'CorrectionRequestCard',
      props: {
        title: 'Address clarification requested',
        requestedBy: 'Sample Adviser',
        targetFieldLabel: 'Residential address',
        reason: 'House number does not match the proof of address document.',
        statusLabel: 'Pending (synthetic)',
      },
    },
  },
  {
    label: 'ErrorRecoveryCard',
    block: {
      type: 'ErrorRecoveryCard',
      props: {
        title: 'Preview request interrupted',
        message: 'A simulated network error occurred. You can retry safely without losing your draft.',
        retryLabel: 'Retry request',
        canRetry: true,
      },
    },
  },
  {
    label: 'DynamicQuestionnaireCard',
    block: {
      type: 'DynamicQuestionnaireCard',
      props: {
        questionnaireId: 'qn-preview',
        title: 'Adaptive CDS Questionnaire',
        description: 'Generated from application state with explicit confirmation.',
        rulesVersion: '2026.13.1',
        requiredTotal: 14,
        requiredCompleted: 4,
        missingCount: 10,
        suggestedCount: 1,
        percentage: 29,
        isPreview: true,
        language: 'en',
      },
    },
  },
  {
    label: 'CategoryInformationCard',
    block: {
      type: 'CategoryInformationCard',
      props: {
        categoryKey: 'bank',
        title: 'Banking information',
        completedCount: 1,
        requiredCount: 3,
        missingCount: 2,
        status: 'in_progress',
        confirmationInvalidated: false,
      },
    },
  },
  {
    label: 'ConditionalQuestionCard',
    block: {
      type: 'ConditionalQuestionCard',
      props: {
        fieldKey: 'business_name',
        label: 'Business / practice name',
        reason: 'Shown because employment status is Self-employed.',
        inputType: 'text',
        required: true,
      },
    },
  },
  {
    label: 'SearchableReferenceSelect',
    block: {
      type: 'SearchableReferenceSelect',
      props: {
        fieldKey: 'bank_branch',
        label: 'Bank branch',
        parentLabel: 'Sample Bank',
        approvalStatus: 'pending_approved_seed',
        options: [],
        notice: 'Official bank/branch reference seed is pending approval.',
      },
    },
  },
  {
    label: 'AddressFormCard',
    block: {
      type: 'AddressFormCard',
      props: {
        title: 'Address details',
        residentialSummary: 'Sample Street, Colombo 07',
        sameAsResidential: 'same',
      },
    },
  },
  {
    label: 'EmploymentInformationCard',
    block: {
      type: 'EmploymentInformationCard',
      props: {
        title: 'Employment details',
        selectedStatus: 'employed',
        employerOrBusinessLabel: 'Sample Holdings',
      },
    },
  },
  {
    label: 'FinancialInformationCard',
    block: {
      type: 'FinancialInformationCard',
      props: {
        title: 'Financial information',
        sourceOfFunds: 'Salary / employment income (sample)',
        incomeBandsPending: true,
      },
    },
  },
  {
    label: 'TaxInformationCard',
    block: {
      type: 'TaxInformationCard',
      props: {
        title: 'Tax & TIN information',
        tinRulePending: true,
        taxResidencyOutsideSl: '',
      },
    },
  },
  {
    label: 'ComplianceQuestionCard',
    block: {
      type: 'ComplianceQuestionCard',
      props: {
        fieldKey: 'pep_declaration',
        title: 'PEP declaration (draft)',
        explanation: 'Awaiting final legal sign-off. Never pre-selected.',
        questionVersion: '2026.13.1-pending-legal-signoff',
        legalTextPendingSignoff: true,
        options: [
          { value: 'yes', label: 'Yes' },
          { value: 'no', label: 'No' },
        ],
      },
    },
  },
  {
    label: 'DraftRecoveryCard',
    block: {
      type: 'DraftRecoveryCard',
      props: {
        savedAtLabel: 'Just now (synthetic)',
        entryCount: 4,
        rulesVersion: '2026.13.1',
        isStale: false,
      },
    },
  },
  {
    label: 'CategoryReviewCard',
    block: {
      type: 'CategoryReviewCard',
      props: {
        categoryKey: 'personal',
        title: 'Personal identity review',
        items: [
          { label: 'Full legal name', value: 'Kasun Perera (Preview)', sourceLabel: 'Entered manually' },
        ],
        confirmed: false,
        needsReconfirmation: false,
      },
    },
  },
  {
    label: 'ValidationSummaryCard',
    block: {
      type: 'ValidationSummaryCard',
      props: {
        blockingCount: 1,
        warningCount: 1,
        pendingCount: 2,
        staffReviewCount: 0,
        passedCount: 12,
        rulesVersion: '2026.14.1-rules',
      },
    },
  },
  {
    label: 'ValidationIssueCard',
    block: {
      type: 'ValidationIssueCard',
      props: {
        title: 'Explicit PEP declaration required',
        message: 'Answer Yes or No explicitly; compliance declarations are never defaulted.',
        severity: 'blocking',
        categoryLabel: 'Compliance',
        actionLabel: 'Review field',
      },
    },
  },
  {
    label: 'FieldCorrectionCard',
    block: {
      type: 'FieldCorrectionCard',
      props: {
        fieldLabel: 'NIC number',
        reason: 'Format must be 12 digits or 9 digits followed by V/X.',
        currentMaskedValue: '••••••5678',
        invalidationWarning: 'Changing this field invalidates Personal identity confirmation only.',
      },
    },
  },
  {
    label: 'DocumentReplacementCard',
    block: {
      type: 'DocumentReplacementCard',
      props: {
        documentTitle: 'NIC front',
        reason: 'Glare obscured the bottom corner of the card.',
        preservesHistory: true,
        uploadsEnabled: false,
      },
    },
  },
  {
    label: 'PendingProcessingCard',
    block: {
      type: 'PendingProcessingCard',
      props: {
        title: 'Document analysis in progress',
        note: 'Readiness refreshes automatically once background extraction finishes.',
        pendingJobsCount: 1,
      },
    },
  },
  {
    label: 'StaffReviewRequiredCard',
    block: {
      type: 'StaffReviewRequiredCard',
      props: {
        title: 'Enhanced compliance review required',
        reason: 'Positive PEP declaration requires manual Senfin compliance verification.',
        categoryLabel: 'Compliance',
      },
    },
  },
  {
    label: 'ApplicationReadinessCard',
    block: {
      type: 'ApplicationReadinessCard',
      props: {
        readinessState: 'incomplete',
        blockingCount: 1,
        unconfirmedCategoriesCount: 3,
        staffReviewCount: 0,
        finalSubmissionEnabled: false,
      },
    },
  },
  {
    label: 'SubmissionSuccessCard',
    block: {
      type: 'SubmissionSuccessCard',
      props: {
        submissionReference: 'PREVIEW-SEN-CDS-2026-AB23CD45',
        submittedAt: '2026-12-22 10:30 AM',
        statusLabel: 'Submitted to Senfin (Preview)',
        brokerDisplayName: 'Senfin Securities Limited',
        assignedAdviserName: null,
        externalCdsNotice:
          'Internal handover preview only. External CSE CDS API submission is unavailable.',
        snapshotHashPrefix: '44fbb7d8a91c02e4',
        isPreview: true,
      },
    },
  },
  {
    label: 'BrokerMessageList (synthetic)',
    block: {
      type: 'BrokerMessageList',
      props: {
        messages: [
          {
            id: 'sample-msg-1',
            senderName: 'Sample Broker Officer',
            senderRole: 'broker_staff',
            senderRoleLabel: 'Operations',
            isHumanStaff: true,
            body: 'We received your sample inquiry and will review once live submission opens.',
            sentAtLabel: 'Synthetic fixture',
            read: false,
          },
        ],
        hasMore: false,
      },
    },
  },
  {
    label: 'BrokerReplyComposer',
    block: {
      type: 'BrokerReplyComposer',
      props: {
        recipientLabel: 'Senfin broker team',
        maxLength: 2000,
        disabled: true,
      },
    },
  },
  {
    label: 'ReplyPreviewCard',
    block: {
      type: 'ReplyPreviewCard',
      props: {
        recipientLabel: 'Senfin broker team',
        draftMessage: 'Thank you, I will upload the updated proof of address shortly.',
        expiresAtLabel: '10 minutes',
        sendingEnabled: false,
        disabledReason: 'Preview fixture — explicit send runs against an authenticated session.',
      },
    },
  },
  {
    label: 'ApplicationUpdateCard',
    block: {
      type: 'ApplicationUpdateCard',
      props: {
        title: 'Application submitted for review',
        summary: 'Sample update showing a formal broker handover notice.',
        statusLabel: 'Under review (synthetic)',
        updatedAtLabel: 'Synthetic fixture',
        isFormalNotice: true,
      },
    },
  },
  {
    label: 'BrokerInformationCard',
    block: {
      type: 'BrokerInformationCard',
      props: {
        companyName: null,
        branchName: null,
        officialPhone: null,
        officialEmail: null,
        configured: false,
      },
    },
  },
  {
    label: 'UnreadMessagesCard',
    block: {
      type: 'UnreadMessagesCard',
      props: {
        unreadMessagesCount: 0,
        unreadNotificationsCount: 2,
        latestSummary: 'No unread broker messages. Two preview system notices await review.',
      },
    },
  },
  {
    label: 'NotificationPreferencesCard',
    block: {
      type: 'NotificationPreferencesCard',
      props: {
        inAppEnabled: true,
        brokerMessagesInApp: true,
        applicationUpdatesInApp: true,
        emailConfigured: false,
        smsConfigured: false,
        pushConfigured: false,
      },
    },
  },
  {
    label: 'RealtimeConnectionIndicator',
    block: {
      type: 'RealtimeConnectionIndicator',
      props: {
        status: 'disconnected_unconfigured',
        lastSyncedLabel: 'Pending Supabase key',
      },
    },
  },
  {
    label: 'CorrectionOverviewCard (synthetic)',
    block: {
      type: 'CorrectionOverviewCard',
      props: {
        activeCount: 3,
        explanation: 'Preview broker correction request requiring bank account update, statement replacement, and clarification.',
        applicantPercent: 33,
        brokerPercent: 0,
      },
    },
  },
  {
    label: 'CorrectionItemCard (synthetic)',
    block: {
      type: 'CorrectionItemCard',
      props: {
        title: 'Dividend bank account number',
        itemTypeLabel: 'Field update',
        categoryLabel: 'Bank details',
        reason: 'Leading zero missing compared to the submitted passbook scan.',
        statusLabel: 'Action needed',
        staffAccepted: false,
      },
    },
  },
  {
    label: 'CorrectionProgressCard (synthetic)',
    block: {
      type: 'CorrectionProgressCard',
      props: {
        applicantCompleted: 1,
        totalItems: 3,
        pendingProcessing: 0,
        staffAccepted: 0,
      },
    },
  },
  {
    label: 'TargetedFieldCorrectionForm (synthetic)',
    block: {
      type: 'TargetedFieldCorrectionForm',
      props: {
        fieldLabel: 'Bank account number',
        previousMaskedValue: '•••••9173',
        proposedMaskedValue: '••••••9173',
        reason: 'Preserve all leading zeros matching your bank statement.',
        lockedNote: 'Identity and compliance fields remain locked.',
      },
    },
  },
  {
    label: 'AdditionalInformationForm (synthetic)',
    block: {
      type: 'AdditionalInformationForm',
      props: {
        title: 'Additional address detail',
        explanation: 'Provide any missing building or apartment number for correspondence.',
        missingFieldsCount: 1,
      },
    },
  },
  {
    label: 'ClarificationResponseCard (synthetic)',
    block: {
      type: 'ClarificationResponseCard',
      props: {
        reason: 'Confirm preferred correspondence address for statements.',
        draftPreview: 'Please use my Colombo 03 residential address for statements.',
        sent: false,
      },
    },
  },
  {
    label: 'CorrectionDiffCard (synthetic)',
    block: {
      type: 'CorrectionDiffCard',
      props: {
        entries: [
          {
            fieldLabel: 'Bank account number',
            previousMasked: '•••••9173',
            proposedMasked: '••••••9173',
            reason: 'Leading zero correction',
            needsReconfirmation: true,
          },
        ],
      },
    },
  },
  {
    label: 'CorrectionValidationCard (synthetic)',
    block: {
      type: 'CorrectionValidationCard',
      props: {
        blockingCount: 0,
        warningCount: 1,
        preservedCategoriesCount: 10,
      },
    },
  },
  {
    label: 'CorrectionConsentCard (synthetic)',
    block: {
      type: 'CorrectionConsentCard',
      props: {
        consentTitle: 'Application accuracy declaration',
        requiresRenewal: true,
        reason: 'Material banking change requires re-confirming the submission declaration.',
      },
    },
  },
  {
    label: 'CorrectionReadinessCard (synthetic)',
    block: {
      type: 'CorrectionReadinessCard',
      props: {
        readinessState: 'incomplete',
        blockingItemsCount: 2,
        reconfirmCount: 1,
      },
    },
  },
  {
    label: 'ResubmissionReviewCard (synthetic)',
    block: {
      type: 'ResubmissionReviewCard',
      props: {
        changedFieldsCount: 1,
        replacedDocsCount: 1,
        clarificationsCount: 1,
      },
    },
  },
  {
    label: 'ResubmissionSuccessCard (synthetic)',
    block: {
      type: 'ResubmissionSuccessCard',
      props: {
        submissionReference: 'PREVIEW-SEN-CDS-2026-000142-R2',
        version: 2,
        originalReference: 'PREVIEW-SEN-CDS-2026-000142',
        brokerDisplayName: 'Senfin Securities Limited',
      },
    },
  },
  {
    label: 'SubmissionHistoryCard (synthetic)',
    block: {
      type: 'SubmissionHistoryCard',
      props: {
        versions: [
          {
            version: 1,
            reference: 'PREVIEW-SEN-CDS-2026-000142',
            summary: 'Original submitted application snapshot (preserved)',
            submittedAt: '2026-12-18 09:42',
          },
          {
            version: 2,
            reference: 'PREVIEW-SEN-CDS-2026-000142-R2',
            summary: 'Corrected bank account, statement v2, clarification',
            submittedAt: '2026-12-22 10:15',
          },
        ],
      },
    },
  },
  {
    label: 'CorrectionRecoveryCard (synthetic)',
    block: {
      type: 'CorrectionRecoveryCard',
      props: {
        message: 'Saved working correction progress was restored safely without affecting your original submission.',
        savedItemsCount: 2,
      },
    },
  },
];
