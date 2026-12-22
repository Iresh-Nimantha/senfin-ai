import type {
  CorrectionItemRecord,
  CorrectionItemType,
  CorrectionLifecycleState,
  CorrectionReasonCode,
  CorrectionReasonRegistryEntry,
  CorrectionTypeRegistryEntry,
} from './types';
import type { ApplicationStatus } from '../../src/lib/supabase/types';

/**
 * Approved allowlisted registry of formal correction types.
 * Arbitrary model-generated correction types are rejected.
 */
export const CORRECTION_TYPE_REGISTRY: Record<CorrectionItemType, CorrectionTypeRegistryEntry> = {
  field_update: {
    itemType: 'field_update',
    label: {
      en: 'Field update',
      si: 'ක්ෂේත්‍ර යාවත්කාලීන කිරීම',
      ta: 'புலம் புதுப்பிப்பு',
    },
    permittedActions: ['edit_authorized_field', 'reconfirm_category'],
    allowsFieldEdit: true,
    allowsDocumentReplacement: false,
    allowsAdditionalDocument: false,
    requiresClarificationMessage: false,
    requiresReconfirmation: true,
    requiresStaffReviewAfterResubmit: true,
    resolutionCondition: 'Authorized field updated, validated, and category reconfirmed.',
  },
  document_replacement: {
    itemType: 'document_replacement',
    label: {
      en: 'Document replacement',
      si: 'ලේඛනය ප්‍රතිස්ථාපනය',
      ta: 'ஆவண மாற்றீடு',
    },
    permittedActions: ['upload_replacement_document', 'review_extracted_comparison', 'reconfirm_category'],
    allowsFieldEdit: false,
    allowsDocumentReplacement: true,
    allowsAdditionalDocument: false,
    requiresClarificationMessage: false,
    requiresReconfirmation: true,
    requiresStaffReviewAfterResubmit: true,
    resolutionCondition: 'New document version uploaded, validated/processed, and original preserved.',
  },
  additional_document: {
    itemType: 'additional_document',
    label: {
      en: 'Additional supporting document',
      si: 'අතිරේක උපකාරක ලේඛනය',
      ta: 'கூடுதல் ஆதார ஆவணம்',
    },
    permittedActions: ['upload_additional_document', 'reconfirm_category'],
    allowsFieldEdit: false,
    allowsDocumentReplacement: false,
    allowsAdditionalDocument: true,
    requiresClarificationMessage: false,
    requiresReconfirmation: false,
    requiresStaffReviewAfterResubmit: true,
    resolutionCondition: 'Required additional document version uploaded and associated.',
  },
  missing_information: {
    itemType: 'missing_information',
    label: {
      en: 'Missing information',
      si: 'අස්ථානගත තොරතුරු',
      ta: 'விடுபட்ட தகவல்',
    },
    permittedActions: ['edit_authorized_field', 'reconfirm_category'],
    allowsFieldEdit: true,
    allowsDocumentReplacement: false,
    allowsAdditionalDocument: false,
    requiresClarificationMessage: false,
    requiresReconfirmation: true,
    requiresStaffReviewAfterResubmit: true,
    resolutionCondition: 'All requested missing fields completed and validated.',
  },
  clarification: {
    itemType: 'clarification',
    label: {
      en: 'Applicant clarification',
      si: 'අයදුම්කරුගේ පැහැදිලි කිරීම',
      ta: 'விண்ணப்பதாரர் விளக்கம்',
    },
    permittedActions: ['send_clarification_message'],
    allowsFieldEdit: false,
    allowsDocumentReplacement: false,
    allowsAdditionalDocument: true,
    requiresClarificationMessage: true,
    requiresReconfirmation: false,
    requiresStaffReviewAfterResubmit: true,
    resolutionCondition: 'Applicant explicitly sent a clarification response referencing this item.',
  },
  compliance_follow_up: {
    itemType: 'compliance_follow_up',
    label: {
      en: 'Compliance follow-up',
      si: 'අනුකූලතා පසු විපරම',
      ta: 'இணக்கத் தொடர் நடவடிக்கை',
    },
    permittedActions: ['edit_authorized_field', 'send_clarification_message', 'reconfirm_category'],
    allowsFieldEdit: true,
    allowsDocumentReplacement: false,
    allowsAdditionalDocument: true,
    requiresClarificationMessage: false,
    requiresReconfirmation: true,
    requiresStaffReviewAfterResubmit: true,
    resolutionCondition: 'Explicit applicant declaration provided and compliance category reconfirmed.',
  },
  tax_information_update: {
    itemType: 'tax_information_update',
    label: {
      en: 'Tax information update',
      si: 'බදු තොරතුරු යාවත්කාලීන කිරීම',
      ta: 'வரித் தகவல் புதுப்பிப்பு',
    },
    permittedActions: ['edit_authorized_field', 'upload_additional_document', 'reconfirm_category'],
    allowsFieldEdit: true,
    allowsDocumentReplacement: false,
    allowsAdditionalDocument: true,
    requiresClarificationMessage: false,
    requiresReconfirmation: true,
    requiresStaffReviewAfterResubmit: true,
    resolutionCondition: 'Tax fields explicitly updated, validated, and category reconfirmed.',
  },
  confirmation_required: {
    itemType: 'confirmation_required',
    label: {
      en: 'Category reconfirmation required',
      si: 'කාණ්ඩය නැවත තහවුරු කිරීම අවශ්‍යයි',
      ta: 'வகை மறுஉறுதிப்படுத்தல் தேவை',
    },
    permittedActions: ['reconfirm_category'],
    allowsFieldEdit: false,
    allowsDocumentReplacement: false,
    allowsAdditionalDocument: false,
    requiresClarificationMessage: false,
    requiresReconfirmation: true,
    requiresStaffReviewAfterResubmit: true,
    resolutionCondition: 'Applicant explicitly reconfirmed the affected category snapshot.',
  },
};

/**
 * Approved correction reason registry distinguishing formal reason codes from free-text explanations.
 */
export const CORRECTION_REASON_REGISTRY: Record<CorrectionReasonCode, CorrectionReasonRegistryEntry> = {
  missing_required_information: {
    reasonCode: 'missing_required_information',
    label: {
      en: 'Missing required information',
      si: 'අවශ්‍ය තොරතුරු අඩුයි',
      ta: 'தேவையான தகவல் இல்லை',
    },
    defaultExplanation: {
      en: 'One or more required application details were incomplete and need to be provided.',
      si: 'අවශ්‍ය අයදුම්පත් තොරතුරු එකක් හෝ කිහිපයක් අසම්පූර්ණ බැවින් ලබා දිය යුතුය.',
      ta: 'ஒன்று அல்லது அதற்கு மேற்பட்ட தேவையான விண்ணப்ப விவரங்கள் முழுமையடையாமல் உள்ளன.',
    },
    recommendedItemTypes: ['missing_information', 'field_update'],
    isFormalRegulatoryReason: false,
  },
  unreadable_document: {
    reasonCode: 'unreadable_document',
    label: {
      en: 'Unreadable document',
      si: 'කියවිය නොහැකි ලේඛනයක්',
      ta: 'படிக்க முடியாத ஆவணம்',
    },
    defaultExplanation: {
      en: 'The uploaded document image or scan is too blurry, dark, or cropped to verify.',
      si: 'උඩුගත කළ ලේඛනය තහවුරු කිරීමට නොහැකි ලෙස අපැහැදිලි හෝ කපා ඇත.',
      ta: 'பதிவேற்றப்பட்ட ஆவணம் தெளிவற்றதாக அல்லது சரிபார்க்க முடியாததாக உள்ளது.',
    },
    recommendedItemTypes: ['document_replacement'],
    isFormalRegulatoryReason: false,
  },
  incomplete_document: {
    reasonCode: 'incomplete_document',
    label: {
      en: 'Incomplete document',
      si: 'අසම්පූර්ණ ලේඛනයක්',
      ta: 'முழுமையற்ற ஆவணம்',
    },
    defaultExplanation: {
      en: 'A required page, edge, or side of the supporting document is missing.',
      si: 'උපකාරක ලේඛනයේ අවශ්‍ය පිටුවක් හෝ පැත්තක් අඩුය.',
      ta: 'ஆதார ஆவணத்தின் தேவையான பக்கம் அல்லது பகுதி விடுபட்டுள்ளது.',
    },
    recommendedItemTypes: ['document_replacement', 'additional_document'],
    isFormalRegulatoryReason: false,
  },
  incorrect_document_type: {
    reasonCode: 'incorrect_document_type',
    label: {
      en: 'Incorrect document type',
      si: 'වැරදි ලේඛන වර්ගයකි',
      ta: 'தவறான ஆவண வகை',
    },
    defaultExplanation: {
      en: 'The uploaded file does not match the required document category.',
      si: 'උඩුගත කළ ගොනුව අවශ්‍ය ලේඛන වර්ගයට නොගැලපේ.',
      ta: 'பதிவேற்றப்பட்ட கோப்பு தேவையான ஆவண வகையுடன் பொருந்தவில்லை.',
    },
    recommendedItemTypes: ['document_replacement'],
    isFormalRegulatoryReason: false,
  },
  identity_information_discrepancy: {
    reasonCode: 'identity_information_discrepancy',
    label: {
      en: 'Identity information discrepancy',
      si: 'අනන්‍යතා තොරතුරු නොගැලපීම',
      ta: 'அடையாளத் தகவல் முரண்பாடு',
    },
    defaultExplanation: {
      en: 'Identity details differ across submitted evidence and require confirmation or correction.',
      si: 'ඉදිරිපත් කළ සාක්ෂි අතර අනන්‍යතා තොරතුරු වෙනස් වන බැවින් තහවුරු කිරීම අවශ්‍යයි.',
      ta: 'சமர்ப்பிக்கப்பட்ட ஆதாரங்களில் அடையாள விவரங்கள் வேறுபடுகின்றன.',
    },
    recommendedItemTypes: ['field_update', 'document_replacement', 'clarification'],
    isFormalRegulatoryReason: true,
  },
  name_discrepancy: {
    reasonCode: 'name_discrepancy',
    label: {
      en: 'Name discrepancy',
      si: 'නමේ නොගැලපීමක්',
      ta: 'பெயர் முரண்பாடு',
    },
    defaultExplanation: {
      en: 'The legal name entered does not match the submitted identity or banking evidence.',
      si: 'ඇතුළත් කළ නම අනන්‍යතා හෝ බැංකු සාක්ෂි සමඟ නොගැලපේ.',
      ta: 'உள்ளிடப்பட்ட சட்டப்பூர்வ பெயர் அடையாளம் அல்லது வங்கி ஆவணத்துடன் பொருந்தவில்லை.',
    },
    recommendedItemTypes: ['field_update', 'clarification', 'document_replacement'],
    isFormalRegulatoryReason: true,
  },
  dob_discrepancy: {
    reasonCode: 'dob_discrepancy',
    label: {
      en: 'Date of birth discrepancy',
      si: 'උපන් දිනයේ නොගැලපීමක්',
      ta: 'பிறந்த தேதி முரண்பாடு',
    },
    defaultExplanation: {
      en: 'The date of birth does not align with the NIC details or identity document.',
      si: 'උපන් දිනය ජාතික හැඳුනුම්පත් තොරතුරු සමඟ නොගැලපේ.',
      ta: 'பிறந்த தேதி தேசிய அடையாள அட்டை விவரங்களுடன் பொருந்தவில்லை.',
    },
    recommendedItemTypes: ['field_update', 'document_replacement'],
    isFormalRegulatoryReason: true,
  },
  address_discrepancy: {
    reasonCode: 'address_discrepancy',
    label: {
      en: 'Address discrepancy',
      si: 'ලිපිනයේ නොගැලපීමක්',
      ta: 'முகவரி முரண்பாடு',
    },
    defaultExplanation: {
      en: 'Current residential address requires supporting proof or clarification relative to NIC evidence.',
      si: 'වත්මන් පදිංචි ලිපිනය සඳහා අතිරේක සාක්ෂි හෝ පැහැදිලි කිරීමක් අවශ්‍යයි.',
      ta: 'தற்போதைய குடியிருப்பு முகவரிக்கு கூடுதல் ஆதாரம் அல்லது விளக்கம் தேவை.',
    },
    recommendedItemTypes: ['additional_document', 'field_update', 'clarification'],
    isFormalRegulatoryReason: false,
  },
  bank_account_discrepancy: {
    reasonCode: 'bank_account_discrepancy',
    label: {
      en: 'Bank account discrepancy',
      si: 'බැංකු ගිණුම් තොරතුරු නොගැලපීම',
      ta: 'வங்கி கணக்கு முரண்பாடு',
    },
    defaultExplanation: {
      en: 'Bank, branch, or account details require correction or updated supporting bank evidence.',
      si: 'බැංකු, ශාඛා හෝ ගිණුම් විස්තර නිවැරදි කිරීම හෝ යාවත්කාලීන බැංකු සාක්ෂි අවශ්‍යයි.',
      ta: 'வங்கி, கிளை அல்லது கணக்கு விவரங்களைச் சரிசெய்யவோ ஆதாரத்தை வழங்கவோ வேண்டும்.',
    },
    recommendedItemTypes: ['field_update', 'document_replacement'],
    isFormalRegulatoryReason: false,
  },
  missing_supporting_evidence: {
    reasonCode: 'missing_supporting_evidence',
    label: {
      en: 'Missing supporting evidence',
      si: 'උපකාරක සාක්ෂි අඩුයි',
      ta: 'ஆதார ஆவணம் இல்லை',
    },
    defaultExplanation: {
      en: 'An additional supporting document is required to complete broker review.',
      si: 'තැරැව්කරු සමාලෝචනය සම්පූර්ණ කිරීමට අතිරේක උපකාරක ලේඛනයක් අවශ්‍යයි.',
      ta: 'தரகர் மதிப்பாய்வை முடிக்க கூடுதல் ஆதார ஆவணம் தேவை.',
    },
    recommendedItemTypes: ['additional_document'],
    isFormalRegulatoryReason: false,
  },
  invalid_field_format: {
    reasonCode: 'invalid_field_format',
    label: {
      en: 'Invalid field format',
      si: 'වැරදි තොරතුරු ආකෘතියකි',
      ta: 'தவறான புலம் வடிவம்',
    },
    defaultExplanation: {
      en: 'A submitted value does not match the approved format requirement.',
      si: 'ඉදිරිපත් කළ අගය අනුමත ආකෘතියට නොගැලපේ.',
      ta: 'சமர்ப்பிக்கப்பட்ட மதிப்பு அங்கீகரிக்கப்பட்ட வடிவத்துடன் பொருந்தவில்லை.',
    },
    recommendedItemTypes: ['field_update'],
    isFormalRegulatoryReason: false,
  },
  additional_compliance_information_required: {
    reasonCode: 'additional_compliance_information_required',
    label: {
      en: 'Additional compliance information required',
      si: 'අතිරේක අනුකූලතා තොරතුරු අවශ්‍යයි',
      ta: 'கூடுதல் இணக்கத் தகவல் தேவை',
    },
    defaultExplanation: {
      en: 'Additional applicant-declared compliance details are required for review.',
      si: 'සමාලෝචනය සඳහා අතිරේක අනුකූලතා ප්‍රකාශන අවශ්‍ය වේ.',
      ta: 'மதிப்பாய்வுக்கு கூடுதல் இணக்க அறிவிப்பு விவரங்கள் தேவை.',
    },
    recommendedItemTypes: ['compliance_follow_up', 'clarification'],
    isFormalRegulatoryReason: true,
  },
  additional_tax_information_required: {
    reasonCode: 'additional_tax_information_required',
    label: {
      en: 'Additional tax information required',
      si: 'අතිරේක බදු තොරතුරු අවශ්‍යයි',
      ta: 'கூடுதல் வரித் தகவல் தேவை',
    },
    defaultExplanation: {
      en: 'Updated tax residency or TIN information is required before approval.',
      si: 'අනුමැතියට පෙර යාවත්කාලීන බදු හෝ TIN තොරතුරු අවශ්‍ය වේ.',
      ta: 'அங்கீகாரத்திற்கு முன் புதுப்பிக்கப்பட்ட வரி அல்லது TIN தகவல் தேவை.',
    },
    recommendedItemTypes: ['tax_information_update', 'additional_document'],
    isFormalRegulatoryReason: true,
  },
  applicant_clarification_required: {
    reasonCode: 'applicant_clarification_required',
    label: {
      en: 'Applicant clarification required',
      si: 'අයදුම්කරුගේ පැහැදිලි කිරීම අවශ්‍යයි',
      ta: 'விண்ணப்பதாரர் விளக்கம் தேவை',
    },
    defaultExplanation: {
      en: 'Senfin staff requested a brief clarification to proceed with your review.',
      si: 'ඔබගේ සමාලෝචනය ඉදිරියට ගෙන යාමට Senfin කාර්ය මණ්ඩලය පැහැදිලි කිරීමක් ඉල්ලා ඇත.',
      ta: 'உங்கள் மதிப்பாய்வைத் தொடர Senfin பணியாளர்கள் விளக்கம் கோரியுள்ளனர்.',
    },
    recommendedItemTypes: ['clarification'],
    isFormalRegulatoryReason: false,
  },
};

/**
 * Deterministic lifecycle transitions.
 * Note: applicants CANNOT transition directly to 'resolved', 'reopened', or 'cancelled'.
 */
const ALLOWED_TRANSITIONS: Record<
  CorrectionLifecycleState,
  Array<{ to: CorrectionLifecycleState; actors: readonly ('applicant' | 'staff' | 'system')[] }>
> = {
  requested: [
    { to: 'viewed', actors: ['applicant', 'system'] },
    { to: 'in_progress', actors: ['applicant', 'system'] },
    { to: 'cancelled', actors: ['staff'] },
  ],
  viewed: [
    { to: 'in_progress', actors: ['applicant', 'system'] },
    { to: 'processing', actors: ['system'] },
    { to: 'cancelled', actors: ['staff'] },
  ],
  in_progress: [
    { to: 'processing', actors: ['system'] },
    { to: 'requires_review', actors: ['system', 'staff'] },
    { to: 'ready_for_resubmission', actors: ['system'] },
    { to: 'cancelled', actors: ['staff'] },
  ],
  processing: [
    { to: 'in_progress', actors: ['system'] },
    { to: 'requires_review', actors: ['system', 'staff'] },
    { to: 'ready_for_resubmission', actors: ['system'] },
    { to: 'cancelled', actors: ['staff'] },
  ],
  requires_review: [
    { to: 'in_progress', actors: ['applicant', 'staff', 'system'] },
    { to: 'ready_for_resubmission', actors: ['system', 'staff'] },
    { to: 'resubmitted', actors: ['applicant', 'system'] },
    { to: 'resolved', actors: ['staff'] },
    { to: 'cancelled', actors: ['staff'] },
  ],
  ready_for_resubmission: [
    { to: 'in_progress', actors: ['applicant', 'system'] },
    { to: 'processing', actors: ['system'] },
    { to: 'resubmitted', actors: ['applicant', 'system'] },
    { to: 'cancelled', actors: ['staff'] },
  ],
  resubmitted: [
    { to: 'resolved', actors: ['staff'] },
    { to: 'reopened', actors: ['staff'] },
    { to: 'cancelled', actors: ['staff'] },
  ],
  resolved: [{ to: 'reopened', actors: ['staff'] }],
  reopened: [
    { to: 'viewed', actors: ['applicant', 'system'] },
    { to: 'in_progress', actors: ['applicant', 'system'] },
    { to: 'cancelled', actors: ['staff'] },
  ],
  cancelled: [],
};

export function canTransitionCorrectionState(
  from: CorrectionLifecycleState,
  to: CorrectionLifecycleState,
  actor: 'applicant' | 'staff' | 'system',
): boolean {
  if (from === to) return true;
  const options = ALLOWED_TRANSITIONS[from] ?? [];
  return options.some((opt) => opt.to === to && opt.actors.includes(actor));
}

export function isActiveCorrectionStatus(status: CorrectionLifecycleState): boolean {
  return (
    status !== 'resolved' &&
    status !== 'cancelled' &&
    status !== 'resubmitted'
  );
}

/**
 * Preserves the authoritative onboarding_applications status contract.
 * Never introduces unsupported statuses such as 'correction_required'.
 */
export function resolveApplicationStatusDuringCorrection(
  currentStatus: ApplicationStatus,
): { allowed: boolean; targetStatus: ApplicationStatus; reason: string } {
  if (currentStatus === 'approved' || currentStatus === 'rejected' || currentStatus === 'withdrawn') {
    return {
      allowed: false,
      targetStatus: currentStatus,
      reason: `Cannot open or apply broker corrections on a terminal '${currentStatus}' application.`,
    };
  }
  if (currentStatus === 'submitted' || currentStatus === 'under_review') {
    return {
      allowed: true,
      targetStatus: 'under_review',
      reason: 'Application remains under_review while formal correction request is active.',
    };
  }
  return {
    allowed: false,
    targetStatus: currentStatus,
    reason: 'Formal broker correction requests apply only to submitted or under_review applications.',
  };
}

export function isItemApplicantSatisfied(item: CorrectionItemRecord): boolean {
  return (
    item.itemStatus === 'ready_for_resubmission' ||
    item.itemStatus === 'resubmitted' ||
    item.itemStatus === 'resolved'
  );
}
