import type { SupportedLocale } from '@/src/lib/i18n/dictionaries';

export type PreviewCorrectionItemType =
  | 'field_update'
  | 'document_replacement'
  | 'clarification'
  | 'confirmation_required';

export type PreviewCorrectionItemStatus =
  | 'requested'
  | 'in_progress'
  | 'processing'
  | 'ready_for_resubmission'
  | 'resubmitted';

export interface PreviewCorrectionItem {
  id: string;
  itemType: PreviewCorrectionItemType;
  categoryKey: 'bank' | 'address' | 'identity' | 'compliance';
  categoryLabel: Record<SupportedLocale, string>;
  title: Record<SupportedLocale, string>;
  reasonCode: string;
  reasonLabel: Record<SupportedLocale, string>;
  reason: Record<SupportedLocale, string>;
  affectedFieldKey?: string;
  affectedFieldLabel?: Record<SupportedLocale, string>;
  originalValue?: string;
  proposedValue?: string;
  affectedDocumentType?: string;
  status: PreviewCorrectionItemStatus;
  staffAccepted: boolean;
}

export interface PreviewSubmissionVersion {
  version: number;
  reference: string;
  parentReference: string | null;
  status: 'under_review' | 'superseded_by_resubmission';
  summary: string;
  submittedAt: string;
  snapshotHashPrefix: string;
}

export function maskCorrectionValue(fieldKey: string | undefined, value: string | undefined): string {
  if (!value) return '—';
  if (fieldKey === 'bank_account_number' || fieldKey === 'nic_number' || fieldKey === 'tin_number') {
    if (value.length <= 4) return '••••';
    return `${'•'.repeat(Math.max(4, value.length - 4))}${value.slice(-4)}`;
  }
  return value;
}

export function createSyntheticPreviewCorrectionItems(): PreviewCorrectionItem[] {
  return [
    {
      id: 'corr-item-bank-acc',
      itemType: 'field_update',
      categoryKey: 'bank',
      categoryLabel: { en: 'Bank account', si: 'බැංකු ගිණුම', ta: 'வங்கி கணக்கு' },
      title: {
        en: 'Correct bank account number',
        si: 'බැංකු ගිණුම් අංකය නිවැරදි කරන්න',
        ta: 'வங்கி கணக்கு எண்ணைச் சரிசெய்யவும்',
      },
      reasonCode: 'bank_account_discrepancy',
      reasonLabel: {
        en: 'Bank account mismatch',
        si: 'බැංකු ගිණුම් නොගැළපීම',
        ta: 'வங்கி கணக்கு முரண்பாடு',
      },
      reason: {
        en: 'Leading zeros were missing compared with the bank confirmation letter. Only this field is unlocked.',
        si: 'බැංකු තහවුරු කිරීමේ ලිපිය සමඟ සසඳන විට මුල් බිංදු අඩුය. මෙම ක්ෂේත්‍රය පමණක් සංස්කරණය කළ හැක.',
        ta: 'வங்கி உறுதிப்படுத்தல் கடிதத்துடன் ஒப்பிடும்போது ஆரம்ப பூஜ்ஜியங்கள் விடுபட்டுள்ளன. இப்புலம் மட்டுமே திறக்கப்பட்டுள்ளது.',
      },
      affectedFieldKey: 'bank_account_number',
      affectedFieldLabel: {
        en: 'Bank account number',
        si: 'බැංකු ගිණුම් අංකය',
        ta: 'வங்கி கணக்கு எண்',
      },
      originalValue: '004829173',
      proposedValue: '',
      status: 'requested',
      staffAccepted: false,
    },
    {
      id: 'corr-item-bank-doc',
      itemType: 'document_replacement',
      categoryKey: 'bank',
      categoryLabel: { en: 'Bank account', si: 'බැංකු ගිණුම', ta: 'வங்கி கணக்கு' },
      title: {
        en: 'Replace bank statement page',
        si: 'බැංකු ප්‍රකාශන පිටුව ප්‍රතිස්ථාපනය කරන්න',
        ta: 'வங்கி அறிக்கை பக்கத்தை மாற்றவும்',
      },
      reasonCode: 'unreadable_document',
      reasonLabel: {
        en: 'Unreadable document',
        si: 'අපැහැදිලි ලේඛනය',
        ta: 'தெளிவற்ற ஆவணம்',
      },
      reason: {
        en: 'Top account number line was cropped. Uploading a new version preserves your original submitted file.',
        si: 'ඉහළ ගිණුම් අංක පේළිය කපා ඇත. නව අනුවාදයක් උඩුගත කිරීම මුල් ගොනුව සුරකිනු ඇත.',
        ta: 'மேல் கணக்கு எண் வரி வெட்டப்பட்டுள்ளது. புதிய பதிப்பைப் பதிவேற்றுவது அசல் கோப்பைப் பாதுகாக்கும்.',
      },
      affectedDocumentType: 'bank_statement',
      status: 'requested',
      staffAccepted: false,
    },
    {
      id: 'corr-item-addr-clarify',
      itemType: 'clarification',
      categoryKey: 'address',
      categoryLabel: { en: 'Residential address', si: 'පදිංචි ලිපිනය', ta: 'குடியிருப்பு முகவரி' },
      title: {
        en: 'Clarify correspondence address preference',
        si: 'ලිපි ගනුදෙනු ලිපිනය පැහැදිලි කරන්න',
        ta: 'தொடர்பு முகவரி விருப்பத்தை விளக்கவும்',
      },
      reasonCode: 'address_discrepancy',
      reasonLabel: {
        en: 'Address clarification',
        si: 'ලිපින පැහැදිලි කිරීම',
        ta: 'முகவரி விளக்கம்',
      },
      reason: {
        en: 'Please confirm whether statements should be sent to your current Colombo address or NIC address.',
        si: 'ප්‍රකාශන ඔබගේ වත්මන් කොළඹ ලිපිනයටද නැතහොත් NIC ලිපිනයටද යැවිය යුතුදැයි තහවුරු කරන්න.',
        ta: 'அறிக்கைகளைத் தற்போதைய கொழும்பு முகவரிக்கு அல்லது NIC முகவரிக்கு அனுப்ப வேண்டுமா என உறுதிப்படுத்தவும்.',
      },
      status: 'requested',
      staffAccepted: false,
    },
  ];
}

export const INITIAL_PREVIEW_SUBMISSION_HISTORY: PreviewSubmissionVersion[] = [
  {
    version: 1,
    reference: 'PREVIEW-SEN-CDS-2026-000142',
    parentReference: null,
    status: 'under_review',
    summary: 'Original application submitted to Senfin review queue',
    submittedAt: '2026-12-18 09:42',
    snapshotHashPrefix: '9a4f2c8e1d',
  },
];

export const CORRECTION_STATUS_LABELS: Record<
  PreviewCorrectionItemStatus,
  Record<SupportedLocale, string>
> = {
  requested: { en: 'Action needed', si: 'ක්‍රියාමාර්ගය අවශ්‍යයි', ta: 'நடவடிக்கை தேவை' },
  in_progress: { en: 'In progress', si: 'ක්‍රියාත්මක වෙමින්', ta: 'செயல்பாட்டில்' },
  processing: { en: 'Processing', si: 'සැකසෙමින්', ta: 'செயலாக்கத்தில்' },
  ready_for_resubmission: { en: 'Ready to resubmit', si: 'නැවත ඉදිරිපත් කිරීමට සූදානම්', ta: 'மறுசமர்ப்பிக்கத் தயார்' },
  resubmitted: { en: 'Resubmitted', si: 'නැවත ඉදිරිපත් කළා', ta: 'மறுசமர்ப்பிக்கப்பட்டது' },
};

export const CORRECTION_COPY: Record<
  SupportedLocale,
  {
    buttonLabel: string;
    dialogTitle: string;
    dialogSubtitle: string;
    previewBanner: string;
    tabOverview: string;
    tabEditDiff: string;
    tabDocsClarify: string;
    tabReviewSubmit: string;
    tabHistory: string;
    applicantProgress: string;
    brokerResolution: string;
    staffPendingNote: string;
    lockedFieldsNote: string;
    saveField: string;
    fieldSaved: string;
    reconfirmCategory: string;
    categoryConfirmed: string;
    preservedConfirmations: string;
    replaceDocBtn: string;
    docReplacedNote: string;
    clarifyPlaceholder: string;
    sendClarifyBtn: string;
    clarifySentNote: string;
    diffTitle: string;
    previousLabel: string;
    proposedLabel: string;
    consentTitle: string;
    consentRenewCheck: string;
    reviewReturnAck: string;
    resubmitBtn: string;
    resubmittedTitle: string;
    resubmittedBody: string;
    historyTitle: string;
    originalPreserved: string;
    recoveryNotice: string;
    authorizedLabel: string;
  }
> = {
  en: {
    buttonLabel: 'Corrections',
    dialogTitle: 'Broker Corrections & Secure Resubmission',
    dialogSubtitle:
      'Resolve only the specific items requested by Senfin staff without restarting your entire CDS application.',
    previewBanner:
      'Interactive preview sandbox using synthetic records. No real broker correction request, document upload, or CDS resubmission is executed.',
    tabOverview: 'Overview',
    tabEditDiff: 'Edit & diff',
    tabDocsClarify: 'Docs & clarify',
    tabReviewSubmit: 'Review & resubmit',
    tabHistory: 'History',
    applicantProgress: 'Your completion',
    brokerResolution: 'Broker acceptance',
    staffPendingNote:
      'Completing items prepares resubmission only. Only authorized Senfin staff can formally accept corrections.',
    lockedFieldsNote:
      'All unrelated identity, employment, and tax fields remain locked and preserved from submission v1.',
    saveField: 'Save targeted update',
    fieldSaved: 'Saved to working revision',
    reconfirmCategory: 'Reconfirm bank category',
    categoryConfirmed: 'Bank category reconfirmed',
    preservedConfirmations:
      'Unchanged valid confirmations preserved: Identity, Employment, Tax, Compliance.',
    replaceDocBtn: 'Attach replacement v2 (preview)',
    docReplacedNote: 'Replacement v2 staged. Original v1 document and checksum remain preserved.',
    clarifyPlaceholder: 'Write a brief clarification referencing this broker request...',
    sendClarifyBtn: 'Send clarification',
    clarifySentNote: 'Clarification recorded (awaiting broker staff review).',
    diffTitle: 'Before-and-after comparison',
    previousLabel: 'Submitted v1',
    proposedLabel: 'Working revision',
    consentTitle: 'Consent re-evaluation',
    consentRenewCheck:
      'I renew my submission-bound accuracy declaration for the updated banking details.',
    reviewReturnAck:
      'I explicitly authorize resubmitting these corrections to the Senfin broker review queue.',
    resubmitBtn: 'Review and resubmit application',
    resubmittedTitle: 'Corrections resubmitted to Senfin',
    resubmittedBody:
      'Your updated submission version has been linked to your existing application and assigned broker team.',
    historyTitle: 'Submission version history',
    originalPreserved: 'Original snapshot v1 preserved immutably',
    recoveryNotice: 'Saved working changes recover automatically if you close or refresh this window.',
    authorizedLabel: 'Authorized',
  },
  si: {
    buttonLabel: 'නිවැරදි කිරීම්',
    dialogTitle: 'තැරැව්කරු නිවැරදි කිරීම් සහ නැවත ඉදිරිපත් කිරීම',
    dialogSubtitle:
      'සම්පූර්ණ CDS අයදුම්පත නැවත ආරම්භ නොකර Senfin කාර්ය මණ්ඩලය ඉල්ලා සිටි විශේෂිත කරුණු පමණක් විසඳන්න.',
    previewBanner:
      'කෘත්‍රිම දත්ත සහිත අන්තර්ක්‍රියාකාරී පෙරදසුනකි. සැබෑ තැරැව්කරු ඉල්ලීමක් හෝ CDS නැවත ඉදිරිපත් කිරීමක් සිදු නොවේ.',
    tabOverview: 'දළ විශ්ලේෂණය',
    tabEditDiff: 'සංස්කරණය සහ වෙනස',
    tabDocsClarify: 'ලේඛන සහ පැහැදිලි කිරීම්',
    tabReviewSubmit: 'සමාලෝචනය',
    tabHistory: 'ඉතිහාසය',
    applicantProgress: 'ඔබගේ සම්පූර්ණත්වය',
    brokerResolution: 'තැරැව්කරු අනුමැතිය',
    staffPendingNote:
      'කරුණු සම්පූර්ණ කිරීම නැවත ඉදිරිපත් කිරීමට සූදානම් කිරීම පමණි. අනුමැතිය Senfin කාර්ය මණ්ඩලයට පමණක් සීමා වේ.',
    lockedFieldsNote:
      'අනෙකුත් අනන්‍යතා, රැකියා සහ බදු ක්ෂේත්‍ර v1 ඉදිරිපත් කිරීමෙන් අගුළු දමා සුරැකේ.',
    saveField: 'යාවත්කාලීනය සුරකින්න',
    fieldSaved: 'වැඩ කරන අනුවාදයට සුරකින ලදී',
    reconfirmCategory: 'බැංකු කාණ්ඩය නැවත තහවුරු කරන්න',
    categoryConfirmed: 'බැංකු කාණ්ඩය නැවත තහවුරු කරන ලදී',
    preservedConfirmations:
      'වෙනස් නොවූ තහවුරු කිරීම් සුරැකී ඇත: අනන්‍යතාවය, රැකියාව, බදු, අනුකූලතාවය.',
    replaceDocBtn: 'ප්‍රතිස්ථාපන v2 අමුණන්න',
    docReplacedNote: 'ප්‍රතිස්ථාපන v2 සූදානම්. මුල් v1 ලේඛනය සුරකින ලදී.',
    clarifyPlaceholder: 'මෙම ඉල්ලීම සම්බන්ධයෙන් පැහැදිලි කිරීමක් ලියන්න...',
    sendClarifyBtn: 'පැහැදිලි කිරීම යවන්න',
    clarifySentNote: 'පැහැදිලි කිරීම වාර්තා කරන ලදී.',
    diffTitle: 'පෙර සහ පසු සංසන්දනය',
    previousLabel: 'ඉදිරිපත් කළ v1',
    proposedLabel: 'නව අනුවාදය',
    consentTitle: 'කැමැත්ත නැවත ඇගයීම',
    consentRenewCheck:
      'යාවත්කාලීන කළ බැංකු තොරතුරු සඳහා නිරවද්‍යතා ප්‍රකාශය නැවත පිළිගනිමි.',
    reviewReturnAck:
      'මෙම නිවැරදි කිරීම් Senfin තැරැව්කරු සමාලෝචන පෝලිමට නැවත ඉදිරිපත් කිරීමට අනුමත කරමි.',
    resubmitBtn: 'සමාලෝචනය කර නැවත ඉදිරිපත් කරන්න',
    resubmittedTitle: 'නිවැරදි කිරීම් නැවත ඉදිරිපත් කරන ලදී',
    resubmittedBody:
      'යාවත්කාලීන අනුවාදය ඔබගේ පවතින අයදුම්පතට සහ තැරැව්කරු කණ්ඩායමට සම්බන්ධ කරන ලදී.',
    historyTitle: 'ඉදිරිපත් කිරීමේ අනුවාද ඉතිහාසය',
    originalPreserved: 'මුල් v1 අනුවාදය වෙනස් නොකර සුරැකේ',
    recoveryNotice: 'කවුළුව නැවත පූරණය කළද සුරකින ලද වෙනස්කම් ප්‍රතිසාධනය වේ.',
    authorizedLabel: 'අවසර ලත්',
  },
  ta: {
    buttonLabel: 'திருத்தங்கள்',
    dialogTitle: 'தரகர் திருத்தங்கள் & பாதுகாப்பான மறுசமர்ப்பிப்பு',
    dialogSubtitle:
      'முழு CDS விண்ணப்பத்தையும் மீண்டும் தொடங்காமல் Senfin பணியாளர்கள் கோரிய குறிப்பிட்ட உருப்படிகளை மட்டும் சரிசெய்யவும்.',
    previewBanner:
      'செயற்கை தரவு கொண்ட ஊடாடும் முன்னோட்டம். உண்மையான தரகர் கோரிக்கை அல்லது CDS மறுசமர்ப்பிப்பு நடைபெறாது.',
    tabOverview: 'சுருக்கம்',
    tabEditDiff: 'திருத்தம் & வேறுபாடு',
    tabDocsClarify: 'ஆவணம் & விளக்கம்',
    tabReviewSubmit: 'மதிப்பாய்வு',
    tabHistory: 'வரலாறு',
    applicantProgress: 'உங்கள் நிறைவு',
    brokerResolution: 'தரகர் ஏற்பு',
    staffPendingNote:
      'உருப்படிகளை முடிப்பது மறுசமர்ப்பிப்புக்குத் தயார்படுத்தும் மட்டுமே. Senfin பணியாளர்கள் மட்டுமே அதிகாரப்பூர்வமாக ஏற்க முடியும்.',
    lockedFieldsNote:
      'மற்ற அடையாளம், வேலைவாய்ப்பு மற்றும் வரி புலங்கள் v1 சமர்ப்பிப்பிலிருந்து பூட்டப்பட்டு பாதுகாக்கப்படுகின்றன.',
    saveField: 'திருத்தத்தைச் சேமி',
    fieldSaved: 'வேலைப் பதிப்பில் சேமிக்கப்பட்டது',
    reconfirmCategory: 'வங்கி வகையை மறுஉறுதிப்படுத்தவும்',
    categoryConfirmed: 'வங்கி வகை மறுஉறுதிப்படுத்தப்பட்டது',
    preservedConfirmations:
      'மாறாத உறுதிப்படுத்தல்கள் பாதுகாக்கப்பட்டுள்ளன: அடையாளம், வேலைவாய்ப்பு, வரி, இணக்கம்.',
    replaceDocBtn: 'மாற்று ஆவணம் v2 இணை',
    docReplacedNote: 'மாற்று v2 தயாராக உள்ளது. அசல் v1 ஆவணம் பாதுகாக்கப்பட்டுள்ளது.',
    clarifyPlaceholder: 'இந்தக் கோரிக்கை தொடர்பான சுருக்கமான விளக்கத்தை எழுதவும்...',
    sendClarifyBtn: 'விளக்கத்தை அனுப்பு',
    clarifySentNote: 'விளக்கம் பதிவு செய்யப்பட்டது.',
    diffTitle: 'முன் மற்றும் பின் ஒப்பீடு',
    previousLabel: 'சமர்ப்பித்த v1',
    proposedLabel: 'வேலைப் பதிப்பு',
    consentTitle: 'சம்மதம் மறுமதிப்பீடு',
    consentRenewCheck:
      'புதுப்பிக்கப்பட்ட வங்கி விவரங்களுக்கான துல்லிய அறிவிப்பை நான் புதுப்பிக்கிறேன்.',
    reviewReturnAck:
      'இத்திருத்தங்களை Senfin தரகர் மதிப்பாய்வு வரிசைக்கு மறுசமர்ப்பிக்க நான் வெளிப்படையாக அனுமதிக்கிறேன்.',
    resubmitBtn: 'மதிப்பாய்வு செய்து மறுசமர்ப்பிக்கவும்',
    resubmittedTitle: 'திருத்தங்கள் மீண்டும் சமர்ப்பிக்கப்பட்டன',
    resubmittedBody:
      'புதுப்பிக்கப்பட்ட சமர்ப்பிப்புப் பதிப்பு உங்கள் தற்போதைய விண்ணப்பத்துடன் இணைக்கப்பட்டுள்ளது.',
    historyTitle: 'சமர்ப்பிப்புப் பதிப்பு வரலாறு',
    originalPreserved: 'அசல் v1 பதிப்பு மாற்றாமல் பாதுகாக்கப்பட்டுள்ளது',
    recoveryNotice: 'பக்கத்தைப் புதுப்பித்தாலும் சேமிக்கப்பட்ட திருத்தங்கள் மீட்டெடுக்கப்படும்.',
    authorizedLabel: 'அனுமதிக்கப்பட்டது',
  },
};
