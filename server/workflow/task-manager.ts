import { isApplicationStatusEditableByApplicant } from '../../src/lib/onboarding/stage-mapping';
import type {
  ResolvedCategoryState,
  ResolvedDocumentRequirement,
  ResolvedFieldRequirement,
  WorkflowInputState,
  WorkflowTask,
} from './types';

function makeTaskId(parts: Array<string | null | undefined>): string {
  return `task:${parts.filter(Boolean).join(':')}`;
}

/**
 * Deterministically builds prioritized registration tasks from authoritative workflow state.
 * Independent tasks remain runnable in parallel while background document extraction is active.
 */
export function generateRegistrationTasks(params: {
  state: WorkflowInputState;
  documents: ResolvedDocumentRequirement[];
  fields: ResolvedFieldRequirement[];
  categories: ResolvedCategoryState[];
}): WorkflowTask[] {
  const { state, documents, fields, categories } = params;
  const appId = state.application?.id ?? null;
  const revision = state.application?.revision ?? null;
  const tasks: WorkflowTask[] = [];

  if (!state.isAuthenticated) {
    tasks.push({
      taskId: makeTaskId(['authenticate']),
      applicationId: null,
      taskType: 'authenticate',
      title: {
        en: 'Sign in with Google',
        si: 'Google හරහා පිවිසෙන්න',
        ta: 'Google மூலம் உள்நுழையவும்',
      },
      description: {
        en: 'Authenticate with Google to create or resume your CDS registration safely.',
        si: 'ආරක්ෂිතව CDS ලියාපදිංචිය ආරම්භ කිරීමට හෝ නැවත ආරම්භ කිරීමට Google හරහා පිවිසෙන්න.',
        ta: 'CDS பதிவைப் பாதுகாப்பாகத் தொடங்க அல்லது தொடர Google மூலம் உள்நுழையவும்.',
      },
      stageId: 'identity_contact',
      categoryKey: null,
      documentType: null,
      fieldKey: null,
      priority: 10,
      applicability: 'required',
      prerequisites: [],
      allowedActions: ['sign_in_google'],
      state: 'pending',
      canRunInParallel: false,
      revision: null,
      featureGateReason: null,
    });
    return tasks;
  }

  if (state.phoneVerificationRequired !== false && !state.phoneVerified) {
    tasks.push({
      taskId: makeTaskId(['verify_phone', state.userId]),
      applicationId: appId,
      taskType: 'verify_phone',
      title: {
        en: 'Verify Sri Lankan mobile number',
        si: 'ශ්‍රී ලංකා ජංගම දුරකථන අංකය තහවුරු කරන්න',
        ta: 'இலங்கை கைபேசி எண்ணைச் சரிபார்க்கவும்',
      },
      description: {
        en: 'Complete SMS OTP verification on your linked Google account before protected onboarding actions.',
        si: 'ආරක්ෂිත ලියාපදිංචි පියවරයන්ට පෙර SMS OTP මගින් දුරකථන අංකය තහවුරු කරන්න.',
        ta: 'பாதுகாக்கப்பட்ட பதிவுப் படிகளுக்கு முன் SMS OTP மூலம் கைபேசி எண்ணைச் சரிபார்க்கவும்.',
      },
      stageId: 'identity_contact',
      categoryKey: 'contact',
      documentType: null,
      fieldKey: 'verified_phone_number',
      priority: 20,
      applicability: 'required',
      prerequisites: ['authenticate'],
      allowedActions: ['verify_mobile_number'],
      state: 'pending',
      canRunInParallel: false,
      revision,
      featureGateReason: null,
    });
    return tasks;
  }

  if (!state.application) {
    tasks.push({
      taskId: makeTaskId(['initialize_application', state.userId]),
      applicationId: null,
      taskType: 'initialize_application',
      title: {
        en: 'Start your CDS registration',
        si: 'ඔබගේ CDS ලියාපදිංචිය ආරම්භ කරන්න',
        ta: 'உங்கள் CDS பதிவைத் தொடங்கவும்',
      },
      description: {
        en: 'Confirm to initialize a single authorized CDS application draft tied to your account.',
        si: 'ඔබගේ ගිණුමට සම්බන්ධ බලයලත් CDS අයදුම්පතක් ආරම්භ කිරීමට තහවුරු කරන්න.',
        ta: 'உங்கள் கணக்குடன் இணைக்கப்பட்ட CDS விண்ணப்பத்தைத் தொடங்க உறுதிப்படுத்தவும்.',
      },
      stageId: 'identity_contact',
      categoryKey: null,
      documentType: null,
      fieldKey: null,
      priority: 30,
      applicability: 'required',
      prerequisites: state.phoneVerificationRequired === false ? ['authenticate'] : ['authenticate', 'verify_phone'],
      allowedActions: state.featureGates.liveOnboardingEnabled ? ['start_application'] : [],
      state: state.featureGates.liveOnboardingEnabled ? 'pending' : 'blocked',
      canRunInParallel: false,
      revision: null,
      featureGateReason: state.featureGates.liveOnboardingEnabled
        ? null
        : 'Application initialization is gated until ENABLE_LIVE_ONBOARDING and database security verification complete.',
    });
    return tasks;
  }

  // Broker corrections take priority when an active correction request is open
  for (const correction of state.brokerCorrections) {
    if (correction.status === 'pending' || correction.status === 'open' || correction.status === 'action_required') {
      tasks.push({
        taskId: makeTaskId(['broker_correction', correction.id]),
        applicationId: appId,
        taskType: 'respond_to_broker_correction',
        title: {
          en: 'Respond to broker correction request',
          si: 'තැරැව්කාර නිවැරදි කිරීමේ ඉල්ලීමට පිළිතුරු දෙන්න',
          ta: 'தரகர் திருத்தக் கோரிக்கைக்கு பதிலளிக்கவும்',
        },
        description: {
          en: `Authorized Senfin staff requested follow-up (${correction.requestType}).`,
          si: `බලයලත් Senfin කාර්ය මණ්ඩලය පසු විපරමක් ඉල්ලා ඇත (${correction.requestType}).`,
          ta: `அங்கீகரிக்கப்பட்ட Senfin பணியாளர்கள் பின்தொடர் நடவடிக்கையைக் கோரியுள்ளனர் (${correction.requestType}).`,
        },
        stageId: 'review_consent_submission',
        categoryKey: null,
        documentType: null,
        fieldKey: correction.targetFieldKey ?? null,
        priority: 35,
        applicability: 'required',
        prerequisites: [],
        allowedActions: ['view_application_status', 'respond_broker_correction'],
        state: 'pending',
        canRunInParallel: true,
        revision,
        featureGateReason: null,
      });
    }
  }

  // Locked submitted/terminal applications generate no edit tasks
  if (!isApplicationStatusEditableByApplicant(state.application.status)) {
    return tasks;
  }

  const uploadsGateReason = state.featureGates.documentUploadsEnabled
    ? null
    : 'Secure document upload pipeline is scheduled for Phase 10.';

  // Document collection, quality, and extraction tasks
  for (const doc of documents) {
    if (doc.applicability === 'required' && !doc.uploaded) {
      tasks.push({
        taskId: makeTaskId(['upload_document', appId, doc.documentType]),
        applicationId: appId,
        taskType: 'upload_document',
        title: {
          en: `Upload ${doc.displayName.en}`,
          si: `${doc.displayName.si} උඩුගත කරන්න`,
          ta: `${doc.displayName.ta} பதிவேற்றவும்`,
        },
        description: doc.description,
        stageId: 'document_collection',
        categoryKey: null,
        documentType: doc.documentType,
        fieldKey: null,
        priority: 40,
        applicability: doc.applicability,
        prerequisites: state.phoneVerificationRequired === false ? ['initialize_application'] : ['verify_phone', 'initialize_application'],
        allowedActions: state.featureGates.documentUploadsEnabled ? ['upload_documents'] : [],
        state: state.featureGates.documentUploadsEnabled ? 'pending' : 'blocked',
        canRunInParallel: true,
        revision,
        featureGateReason: uploadsGateReason,
      });
    } else if (doc.uploaded && (doc.qualityState === 'needs_retake' || doc.qualityState === 'unreadable')) {
      tasks.push({
        taskId: makeTaskId(['resolve_document_quality', appId, doc.documentType]),
        applicationId: appId,
        taskType: 'resolve_document_quality',
        title: {
          en: `Replace unreadable ${doc.displayName.en}`,
          si: `පැහැදිලි නැති ${doc.displayName.si} නැවත උඩුගත කරන්න`,
          ta: `தெளிவற்ற ${doc.displayName.ta} மீண்டும் பதிவேற்றவும்`,
        },
        description: {
          en: 'The previous image did not pass clarity checks. Upload a clearer copy.',
          si: 'පෙර රූපය පැහැදිලි බවේ පරීක්ෂාවෙන් අසමත් විය. පැහැදිලි පිටපතක් උඩුගත කරන්න.',
          ta: 'முந்தைய படம் தெளிவுச் சோதனையில் தோல்வியடைந்தது. தெளிவான நகலைப் பதிவேற்றவும்.',
        },
        stageId: 'document_collection',
        categoryKey: null,
        documentType: doc.documentType,
        fieldKey: null,
        priority: 42,
        applicability: 'required',
        prerequisites: [],
        allowedActions: state.featureGates.documentUploadsEnabled ? ['replace_document'] : [],
        state: state.featureGates.documentUploadsEnabled ? 'pending' : 'blocked',
        canRunInParallel: true,
        revision,
        featureGateReason: uploadsGateReason,
      });
    } else if (doc.uploaded && doc.extractionStatus === 'failed') {
      tasks.push({
        taskId: makeTaskId(['replace_document', appId, doc.documentType]),
        applicationId: appId,
        taskType: 'replace_document',
        title: {
          en: `Retry analysis for ${doc.displayName.en}`,
          si: `${doc.displayName.si} විශ්ලේෂණය නැවත උත්සාහ කරන්න`,
          ta: `${doc.displayName.ta} பகுப்பாய்வை மீண்டும் முயற்சிக்கவும்`,
        },
        description: {
          en: 'Document extraction failed. Retry once the Phase 11 extraction pipeline is enabled or replace the file.',
          si: 'ලේඛන නිස්සාරණය අසාර්ථක විය. නැවත උත්සාහ කරන්න හෝ ගොනුව ප්‍රතිස්ථාපනය කරන්න.',
          ta: 'ஆவணப் பிரித்தெடுத்தல் தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும் அல்லது கோப்பை மாற்றவும்.',
        },
        stageId: 'extraction_comparison',
        categoryKey: null,
        documentType: doc.documentType,
        fieldKey: null,
        priority: 50,
        applicability: 'required',
        prerequisites: [],
        allowedActions: state.featureGates.extractionPipelineEnabled ? ['retry_extraction'] : [],
        state: state.featureGates.extractionPipelineEnabled ? 'pending' : 'blocked',
        canRunInParallel: true,
        revision,
        featureGateReason: state.featureGates.extractionPipelineEnabled
          ? null
          : 'OCR and vision extraction pipeline is scheduled for Phase 11.',
      });
    } else if (
      doc.uploaded &&
      (doc.extractionStatus === 'queued' || doc.extractionStatus === 'processing')
    ) {
      tasks.push({
        taskId: makeTaskId(['wait_for_extraction', appId, doc.documentType]),
        applicationId: appId,
        taskType: 'wait_for_extraction',
        title: {
          en: `Analyzing ${doc.displayName.en}`,
          si: `${doc.displayName.si} විශ්ලේෂණය කරමින්`,
          ta: `${doc.displayName.ta} பகுப்பாய்வு செய்யப்படுகிறது`,
        },
        description: {
          en: 'Background document extraction is running. You can complete independent categories while waiting.',
          si: 'පසුබිම් ලේඛන විශ්ලේෂණය ක්‍රියාත්මකයි. රැඳී සිටින අතරතුර වෙනත් තොරතුරු සම්පූර්ණ කළ හැක.',
          ta: 'பின்னணி ஆவணப் பகுப்பாய்வு நடைபெறுகிறது. காத்திருக்கும்போது பிற விவரங்களை நிரப்பலாம்.',
        },
        stageId: 'extraction_comparison',
        categoryKey: null,
        documentType: doc.documentType,
        fieldKey: null,
        priority: 55,
        applicability: 'required',
        prerequisites: [],
        allowedActions: ['view_extraction_status'],
        state: 'waiting',
        canRunInParallel: true,
        revision,
        featureGateReason: null,
      });
    }
  }

  // Critical field conflict tasks
  for (const field of fields) {
    if (field.hasConflict) {
      tasks.push({
        taskId: makeTaskId(['resolve_field_conflict', appId, field.fieldKey]),
        applicationId: appId,
        taskType: 'resolve_field_conflict',
        title: {
          en: `Resolve conflict: ${field.labels.en}`,
          si: `ගැටුම නිරාකරණය කරන්න: ${field.labels.si}`,
          ta: `முரண்பாட்டைத் தீர்க்கவும்: ${field.labels.ta}`,
        },
        description: {
          en: 'Multiple evidence sources disagree on this value. Review and confirm the accurate value explicitly.',
          si: 'සාක්ෂි මූලාශ්‍ර කිහිපයක් මෙම අගය සම්බන්ධයෙන් නොගැලපේ. නිවැරදි අගය තහවුරු කරන්න.',
          ta: 'பல ஆதாரங்களில் இந்த மதிப்பு வேறுபடுகிறது. சரியான மதிப்பை உறுதிப்படுத்தவும்.',
        },
        stageId: 'missing_info_validation',
        categoryKey: field.categoryKey,
        documentType: null,
        fieldKey: field.fieldKey,
        priority: 60,
        applicability: 'required',
        prerequisites: [],
        allowedActions: state.featureGates.adaptiveFormsEnabled ? ['edit_application'] : [],
        state: 'pending',
        canRunInParallel: true,
        revision,
        featureGateReason: state.featureGates.adaptiveFormsEnabled
          ? null
          : 'Adaptive conflict-resolution forms are scheduled for Phase 12.',
      });
    }
  }

  // Missing required field tasks (skip consent which is Stage 5)
  for (const category of categories) {
    if (category.categoryKey === 'consent') {
      continue;
    }
    if (category.missingFieldKeys.length > 0) {
      tasks.push({
        taskId: makeTaskId(['provide_missing_information', appId, category.categoryKey]),
        applicationId: appId,
        taskType: 'provide_missing_information',
        title: {
          en: `Complete ${category.title.en}`,
          si: `${category.title.si} සම්පූර්ණ කරන්න`,
          ta: `${category.title.ta} நிரப்பவும்`,
        },
        description: {
          en: `${category.missingFieldKeys.length} required detail(s) still missing in this category.`,
          si: `මෙම කාණ්ඩයේ අවශ්‍ය තොරතුරු ${category.missingFieldKeys.length} ක් අඩුයි.`,
          ta: `இந்த வகையில் ${category.missingFieldKeys.length} தேவையான விவரங்கள் விடுபட்டுள்ளன.`,
        },
        stageId: 'missing_info_validation',
        categoryKey: category.categoryKey,
        documentType: null,
        fieldKey: category.missingFieldKeys[0] ?? null,
        priority: 70,
        applicability: 'required',
        prerequisites: [],
        allowedActions: state.featureGates.adaptiveFormsEnabled ? ['edit_application'] : [],
        state: 'pending',
        canRunInParallel: true,
        revision,
        featureGateReason: state.featureGates.adaptiveFormsEnabled
          ? null
          : 'Adaptive registration forms are scheduled for Phase 12.',
      });
    } else if (category.confirmationInvalidated || category.requiresConfirmation) {
      tasks.push({
        taskId: makeTaskId(['confirm_category', appId, category.categoryKey]),
        applicationId: appId,
        taskType: category.confirmationInvalidated ? 'review_category' : 'confirm_category',
        title: {
          en: category.confirmationInvalidated
            ? `Reconfirm ${category.title.en}`
            : `Confirm ${category.title.en}`,
          si: `${category.title.si} තහවුරු කරන්න`,
          ta: `${category.title.ta} உறுதிப்படுத்தவும்`,
        },
        description: {
          en: category.confirmationInvalidated
            ? 'A material change invalidated the earlier confirmation for this category.'
            : 'Review and explicitly confirm the values in this category.',
          si: category.confirmationInvalidated
            ? 'සිදු කළ වෙනසක් නිසා මෙම කාණ්ඩයේ පෙර තහවුරු කිරීම අවලංගු වී ඇත.'
            : 'මෙම කාණ්ඩයේ තොරතුරු පරීක්ෂා කර පැහැදිලිව තහවුරු කරන්න.',
          ta: category.confirmationInvalidated
            ? 'செய்யப்பட்ட மாற்றம் முந்தைய உறுதிப்படுத்தலை செல்லாததாக்கியது.'
            : 'இந்த வகையின் விவரங்களைச் சரிபார்த்து உறுதிப்படுத்தவும்.',
        },
        stageId: 'missing_info_validation',
        categoryKey: category.categoryKey,
        documentType: null,
        fieldKey: null,
        priority: 80,
        applicability: 'required',
        prerequisites: [],
        allowedActions: ['prepare_category_review'],
        state: 'pending',
        canRunInParallel: true,
        revision,
        featureGateReason: null,
      });
    }
  }

  // Stage 5: Review, Consent, and gated Final Submission
  tasks.push({
    taskId: makeTaskId(['review_application', appId]),
    applicationId: appId,
    taskType: 'review_application',
    title: {
      en: 'Review complete application summary',
      si: 'සම්පූර්ණ අයදුම්පත් සාරාංශය සමාලෝචනය කරන්න',
      ta: 'முழு விண்ணப்பச் சுருக்கத்தை மதிப்பாய்வு செய்யவும்',
    },
    description: {
      en: 'Check every category, document, and declaration before final consent.',
      si: 'අවසාන කැමැත්ත ලබා දීමට පෙර සියලු කාණ්ඩ සහ ලේඛන පරීක්ෂා කරන්න.',
      ta: 'இறுதி சம்மதம் அளிக்கும் முன் அனைத்து வகைகளையும் ஆவணங்களையும் சரிபார்க்கவும்.',
    },
    stageId: 'review_consent_submission',
    categoryKey: null,
    documentType: null,
    fieldKey: null,
    priority: 90,
    applicability: 'required',
    prerequisites: [],
    allowedActions: ['prepare_application_review'],
    state: 'pending',
    canRunInParallel: false,
    revision,
    featureGateReason: null,
  });

  if (!state.acceptedConsentKeys.includes('cds_terms_consent')) {
    tasks.push({
      taskId: makeTaskId(['provide_consent', appId]),
      applicationId: appId,
      taskType: 'provide_consent',
      title: {
        en: 'Review and accept approved CDS consents',
        si: 'අනුමත CDS කැමැත්ත පරීක්ෂා කර පිළිගන්න',
        ta: 'அங்கீகரிக்கப்பட்ட CDS சம்மதங்களைப் படித்து ஏற்கவும்',
      },
      description: {
        en: 'Consent declarations require explicit human confirmation and approved legal wording.',
        si: 'කැමැත්ත ප්‍රකාශන සඳහා පැහැදිලි මිනිස් තහවුරු කිරීමක් සහ අනුමත නීතිමය පාඨයක් අවශ්‍ය වේ.',
        ta: 'சம்மத அறிவிப்புகளுக்கு வெளிப்படையான பயனர் உறுதிப்படுத்தலும் அங்கீகரிக்கப்பட்ட சட்ட வாசகமும் தேவை.',
      },
      stageId: 'review_consent_submission',
      categoryKey: 'consent',
      documentType: null,
      fieldKey: 'cds_terms_consent',
      priority: 100,
      applicability: 'required',
      prerequisites: ['review_application'],
      allowedActions: state.featureGates.finalSubmissionEnabled ? ['provide_consent'] : [],
      state: state.featureGates.finalSubmissionEnabled ? 'pending' : 'blocked',
      canRunInParallel: false,
      revision,
      featureGateReason: state.featureGates.finalSubmissionEnabled
        ? null
        : 'Legal consent recording and final submission are scheduled for Phase 15.',
    });
  }

  tasks.push({
    taskId: makeTaskId(['submit_application', appId]),
    applicationId: appId,
    taskType: 'submit_application',
    title: {
      en: 'Submit application to Senfin staff',
      si: 'Senfin කාර්ය මණ්ඩලයට අයදුම්පත ඉදිරිපත් කරන්න',
      ta: 'விண்ணப்பத்தை Senfin பணியாளர்களுக்கு சமர்ப்பிக்கவும்',
    },
    description: {
      en: 'Submission sends your package for Senfin compliance review; it does not equal official CDS account approval.',
      si: 'ඉදිරිපත් කිරීමෙන් ඔබගේ අයදුම්පත Senfin සමාලෝචනය සඳහා යවනු ලැබේ; එය නිල CDS අනුමැතියක් නොවේ.',
      ta: 'சமர்ப்பிப்பு உங்கள் விண்ணப்பத்தை Senfin மதிப்பாய்வுக்கு அனுப்பும்; இது அதிகாரப்பூர்வ CDS ஒப்புதல் அல்ல.',
    },
    stageId: 'review_consent_submission',
    categoryKey: null,
    documentType: null,
    fieldKey: null,
    priority: 110,
    applicability: 'required',
    prerequisites: ['review_application', 'provide_consent'],
    allowedActions: state.featureGates.finalSubmissionEnabled ? ['submit_application'] : [],
    state: state.featureGates.finalSubmissionEnabled ? 'pending' : 'blocked',
    canRunInParallel: false,
    revision,
    featureGateReason: state.featureGates.finalSubmissionEnabled
      ? null
      : 'Final submission remains disabled until Phase 15 consent & submission verification completes.',
  });

  return tasks.sort((a, b) => a.priority - b.priority);
}
