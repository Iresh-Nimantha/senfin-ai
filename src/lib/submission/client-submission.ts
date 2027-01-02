import type { SupportedLocale } from '@/src/lib/i18n/dictionaries';

export type PreviewFinalCategoryKey = 'personal' | 'contact' | 'bank' | 'compliance';

export interface PreviewFinalField {
  fieldKey: string;
  label: Record<SupportedLocale, string>;
  value: string;
  required: boolean;
  sensitive?: boolean;
  inputType?: 'text' | 'select';
  options?: Array<{ value: string; label: string }>;
}

export interface PreviewFinalCategory {
  categoryKey: PreviewFinalCategoryKey;
  title: Record<SupportedLocale, string>;
  fields: PreviewFinalField[];
}

export interface PreviewAgreement {
  consentKey: string;
  title: Record<SupportedLocale, string>;
  text: Record<SupportedLocale, string>;
  textVersion: string;
  mandatory: boolean;
  approvalStatus: 'pending_approval' | 'approved';
  boundToSnapshot: boolean;
}

export interface PreviewSubmissionDocument {
  documentId: string;
  documentType: string;
  label: Record<SupportedLocale, string>;
  version: number;
  status: 'completed';
  qualityVerdict: 'clear';
}

export interface PreviewCommittedReceipt {
  submissionReference: string;
  submittedAt: string;
  snapshotHash: string;
  brokerDisplayName: string;
  assignedAdviserName: string | null;
  reviewQueue: 'unassigned_review_queue';
  externalCdsStatus: 'not_submitted_external_api_unavailable';
}

export function createInitialFinalReviewCategories(): PreviewFinalCategory[] {
  return [
    {
      categoryKey: 'personal',
      title: {
        en: 'Personal identity',
        si: 'පුද්ගලික අනන්‍යතාව',
        ta: 'தனிப்பட்ட அடையாளம்',
      },
      fields: [
        {
          fieldKey: 'full_legal_name',
          label: { en: 'Full legal name', si: 'සම්පූර්ණ නම', ta: 'முழுப் பெயர்' },
          value: 'Kasun Perera',
          required: true,
        },
        {
          fieldKey: 'nic_number',
          label: { en: 'NIC number', si: 'ජා.හැ. අංකය', ta: 'அடையாள அட்டை எண்' },
          value: '199412345678',
          required: true,
          sensitive: true,
        },
      ],
    },
    {
      categoryKey: 'contact',
      title: {
        en: 'Contact information',
        si: 'සම්බන්ධතා තොරතුරු',
        ta: 'தொடர்பு விவரங்கள்',
      },
      fields: [
        {
          fieldKey: 'email_address',
          label: { en: 'Email address', si: 'විද්‍යුත් තැපෑල', ta: 'மின்னஞ்சல்' },
          value: 'preview@senfin.example',
          required: true,
        },
      ],
    },
    {
      categoryKey: 'bank',
      title: {
        en: 'Banking information',
        si: 'බැංකු තොරතුරු',
        ta: 'வங்கி விவரங்கள்',
      },
      fields: [
        {
          fieldKey: 'dividend_bank_account',
          label: {
            en: 'Dividend bank account (digits)',
            si: 'ලාභාංශ බැංකු ගිණුම් අංකය',
            ta: 'ஈவுத்தொகை கணக்கு எண்',
          },
          value: '00123456',
          required: true,
          sensitive: true,
        },
      ],
    },
    {
      categoryKey: 'compliance',
      title: {
        en: 'Compliance declarations',
        si: 'අනුකූලතා ප්‍රකාශන',
        ta: 'இணக்க அறிவிப்புகள்',
      },
      fields: [
        {
          fieldKey: 'pep_declaration',
          label: {
            en: 'Politically Exposed Person (PEP)?',
            si: 'දේශපාලනිකව නිරාවරණය වූ පුද්ගලයෙක්ද?',
            ta: 'அரசியல் ரீதியாக வெளிப்படுத்தப்பட்ட நபரா?',
          },
          value: '',
          required: true,
          inputType: 'select',
          options: [
            { value: '', label: 'Select explicitly...' },
            { value: 'no', label: 'No' },
            { value: 'yes', label: 'Yes (compliance review required)' },
          ],
        },
      ],
    },
  ];
}

export const PREVIEW_DOCUMENTS: readonly PreviewSubmissionDocument[] = [
  {
    documentId: 'doc-preview-nic-front',
    documentType: 'nic_front',
    label: { en: 'NIC (front)', si: 'ජා.හැ. (ඉදිරිපස)', ta: 'அடையாள அட்டை (முன்)' },
    version: 1,
    status: 'completed',
    qualityVerdict: 'clear',
  },
  {
    documentId: 'doc-preview-nic-back',
    documentType: 'nic_back',
    label: { en: 'NIC (back)', si: 'ජා.හැ. (පසුපස)', ta: 'அடையாள அட்டை (பின்)' },
    version: 1,
    status: 'completed',
    qualityVerdict: 'clear',
  },
  {
    documentId: 'doc-preview-bank',
    documentType: 'bank_statement',
    label: { en: 'Bank proof (sample)', si: 'බැංකු ලේඛනය (නියැදිය)', ta: 'வங்கி ஆவணம் (மாதிரி)' },
    version: 1,
    status: 'completed',
    qualityVerdict: 'clear',
  },
];

export const PREVIEW_AGREEMENTS: readonly PreviewAgreement[] = [
  {
    consentKey: 'information_accuracy_declaration',
    title: {
      en: 'Declaration of Accuracy',
      si: 'තොරතුරු නිවැරදි බවට ප්‍රකාශය',
      ta: 'தகவல் துல்லிய அறிவிப்பு',
    },
    text: {
      en: 'Technical preview: I confirm the details reviewed in this application are complete and accurate. Official Senfin legal wording awaits final compliance approval.',
      si: 'තාක්ෂණික පෙරදසුන: මෙහි සමාලෝචනය කළ තොරතුරු සම්පූර්ණ හා නිවැරදි බව මම තහවුරු කරමි.',
      ta: 'தொழில்நுட்ப முன்னோட்டம்: இங்கு மதிப்பாய்வு செய்த தகவல்கள் முழுமையானவை மற்றும் சரியானவை என்பதை உறுதிப்படுத்துகிறேன்.',
    },
    textVersion: '2026.15.1-preview',
    mandatory: true,
    approvalStatus: 'pending_approval',
    boundToSnapshot: true,
  },
  {
    consentKey: 'cds_application_declaration',
    title: {
      en: 'CDS Handover Declaration',
      si: 'CDS භාරදීමේ ප්‍රකාශය',
      ta: 'CDS ஒப்படைப்பு அறிவிப்பு',
    },
    text: {
      en: 'Technical preview: Submitting routes this application into the Senfin broker review queue and does not open an external CDS account automatically. Official CSE CDS agreement text awaits import.',
      si: 'තාක්ෂණික පෙරදසුන: ඉදිරිපත් කිරීම Senfin තැරැව්කරු සමාලෝචන පෝලිමට යොමු කරයි. මෙය බාහිර CDS ගිණුමක් ස්වයංක්‍රීයව විවෘත නොකරයි.',
      ta: 'தொழில்நுட்ப முன்னோட்டம்: சமர்ப்பித்தல் விண்ணப்பத்தை Senfin தரகர் மதிப்பாய்வு வரிசைக்கு அனுப்புகிறது; வெளிப்புற CDS கணக்கை தானாகத் திறக்காது.',
    },
    textVersion: '2026.15.1-preview',
    mandatory: true,
    approvalStatus: 'pending_approval',
    boundToSnapshot: true,
  },
  {
    consentKey: 'optional_market_updates',
    title: {
      en: 'Optional Market Updates',
      si: 'විකල්ප වෙළඳපොළ යාවත්කාලීන',
      ta: 'விருப்ப சந்தை அறிவிப்புகள்',
    },
    text: {
      en: 'Optional: Receive educational market updates from Senfin. Leaving this unchecked will not affect your application.',
      si: 'විකල්පයි: Senfin වෙතින් අධ්‍යාපනික වෙළඳපොළ යාවත්කාලීන ලබා ගන්න. මෙය නොතේරීම ඔබේ අයදුම්පතට බලපාන්නේ නැත.',
      ta: 'விருப்பத்தேர்வு: Senfin இலிருந்து கல்வி சந்தை அறிவிப்புகளைப் பெறலாம். இதைத் தவிர்த்தால் விண்ணப்பம் பாதிக்கப்படாது.',
    },
    textVersion: '2026.15.1-preview',
    mandatory: false,
    approvalStatus: 'approved',
    boundToSnapshot: false,
  },
];

export async function computePreviewApplicationSnapshotHash(
  categories: readonly PreviewFinalCategory[],
): Promise<string> {
  const normalized = [...categories]
    .sort((a, b) => a.categoryKey.localeCompare(b.categoryKey))
    .map((c) => ({
      categoryKey: c.categoryKey,
      fields: [...c.fields]
        .sort((a, b) => a.fieldKey.localeCompare(b.fieldKey))
        .map((f) => ({ fieldKey: f.fieldKey, value: f.value })),
    }));
  const bytes = new TextEncoder().encode(JSON.stringify(normalized));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function maskPreviewSensitive(value: string, sensitive?: boolean): string {
  if (!sensitive) return value || '—';
  if (!value) return '—';
  return value.length > 4 ? `••••${value.slice(-4)}` : '••••';
}

export function buildPreviewReference(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  let suffix = '';
  for (let i = 0; i < 8; i++) suffix += chars[buf[i]! % chars.length];
  return `PREVIEW-SEN-CDS-2026-${suffix}`;
}

export function buildAcknowledgmentText(receipt: PreviewCommittedReceipt): string {
  return [
    'Senfin Securities Limited — CDS Application Preview Acknowledgment',
    '------------------------------------------------------------------',
    `Reference: ${receipt.submissionReference}`,
    `Submitted At: ${receipt.submittedAt}`,
    `Snapshot Hash (SHA-256): ${receipt.snapshotHash}`,
    `Broker: ${receipt.brokerDisplayName}`,
    `Review Queue: ${receipt.reviewQueue}`,
    `External CDS Status: ${receipt.externalCdsStatus}`,
    '',
    'Notice: This preview acknowledgment is NOT an official CDS account certificate.',
    'External CDS account opening is handled separately by authorized staff.',
  ].join('\n');
}
