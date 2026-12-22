import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import type { FieldOriginType, FieldProvenanceRecord } from './types';
import { RECONCILIATION_RULES_VERSION } from './types';

/**
 * Applicant-facing plain-language origin labels (multilingual en/si/ta).
 * Deliberately avoids claiming AI suggestions are "verified" or "approved".
 */
export const PLAIN_ORIGIN_LABELS: Readonly<
  Record<FieldOriginType, Record<SupportedLocale, string>>
> = {
  authenticated_account: {
    en: 'Retrieved from your verified account',
    si: 'ඔබගේ තහවුරු කළ ගිණුමෙන් ලබාගත්තා',
    ta: 'உங்கள் சரிபார்க்கப்பட்ட கணக்கிலிருந்து பெறப்பட்டது',
  },
  verified_contact: {
    en: 'Retrieved from your verified account',
    si: 'ඔබගේ තහවුරු කළ ගිණුමෙන් ලබාගත්තා',
    ta: 'உங்கள் சரிபார்க்கப்பட்ட கணக்கிலிருந்து பெறப்பட்டது',
  },
  document_extracted: {
    en: 'Extracted from your uploaded document',
    si: 'ඔබ උඩුගත කළ ලේඛනයෙන් ලබාගත්තා',
    ta: 'நீங்கள் பதிவேற்றிய ஆவணத்திலிருந்து பெறப்பட்டது',
  },
  ocr_candidate: {
    en: 'Extracted from your document text',
    si: 'ඔබගේ ලේඛන පෙළෙන් ලබාගත්තා',
    ta: 'உங்கள் ஆவண உரையிலிருந்து பெறப்பட்டது',
  },
  vision_candidate: {
    en: 'Extracted from your document image',
    si: 'ඔබගේ ලේඛන රූපයෙන් ලබාගත්තා',
    ta: 'உங்கள் ஆவண படத்திலிருந்து பெறப்பட்டது',
  },
  structured_ai_candidate: {
    en: 'Please confirm this information',
    si: 'කරුණාකර මෙම තොරතුරු තහවුරු කරන්න',
    ta: 'தயவுசெய்து இந்தத் தகவலை உறுதிப்படுத்தவும்',
  },
  deterministic_derivation: {
    en: 'Calculated from your date of birth',
    si: 'ඔබගේ උපන් දිනය අනුව ගණනය කරන ලදී',
    ta: 'உங்கள் பிறந்த தேதியிலிருந்து கணக்கிடப்பட்டது',
  },
  approved_reference_data: {
    en: 'Matched using bank reference data',
    si: 'බැංකු යොමු දත්ත භාවිතයෙන් ගලපන ලදී',
    ta: 'வங்கி குறிப்புத் தரவைப் பயன்படுத்திப் பொருத்தப்பட்டது',
  },
  applicant_entered: {
    en: 'Entered by you — please confirm',
    si: 'ඔබ විසින් ඇතුළත් කරන ලදී — තහවුරු කරන්න',
    ta: 'நீங்கள் உள்ளிட்டது — உறுதிப்படுத்தவும்',
  },
  applicant_confirmed: {
    en: 'Confirmed by you',
    si: 'ඔබ විසින් තහවුරු කරන ලදී',
    ta: 'நீங்கள் உறுதிப்படுத்தியது',
  },
  authorized_staff_correction: {
    en: 'Updated by authorized staff',
    si: 'බලයලත් කාර්ය මණ්ඩලය විසින් යාවත්කාලීන කරන ලදී',
    ta: 'அங்கீகரிக்கப்பட்ட பணியாளர்களால் புதுப்பிக்கப்பட்டது',
  },
};

export function getPlainOriginLabel(
  origin: FieldOriginType | null,
  documentType?: string | null,
  fieldKey?: string,
): Record<SupportedLocale, string> {
  if (!origin) {
    return {
      en: 'Please confirm this information',
      si: 'කරුණාකර මෙම තොරතුරු තහවුරු කරන්න',
      ta: 'தயவுசெய்து இந்தத் தகவலை உறுதிப்படுத்தவும்',
    };
  }

  if (
    (origin === 'document_extracted' ||
      origin === 'ocr_candidate' ||
      origin === 'vision_candidate') &&
    (documentType === 'nic_front' || documentType === 'nic_back')
  ) {
    return {
      en: 'Extracted from your NIC',
      si: 'ඔබගේ ජාතික හැඳුනුම්පතෙන් ලබාගත්තා',
      ta: 'உங்கள் தேசிய அடையாள அட்டையிலிருந்து பெறப்பட்டது',
    };
  }

  if (origin === 'deterministic_derivation' && fieldKey === 'date_of_birth') {
    return {
      en: 'Derived from your NIC number — please confirm',
      si: 'ඔබගේ NIC අංකයෙන් ලබාගත්තා — තහවුරු කරන්න',
      ta: 'உங்கள் NIC எண்ணிலிருந்து பெறப்பட்டது — உறுதிப்படுத்தவும்',
    };
  }

  if (origin === 'deterministic_derivation' && fieldKey === 'correspondence_address_line1') {
    return {
      en: 'Suggested from your residential address',
      si: 'ඔබගේ පදිංචි ලිපිනය අනුව යෝජනා කරන ලදී',
      ta: 'உங்கள் வசிப்பிட முகவரியிலிருந்து பரிந்துரைக்கப்பட்டது',
    };
  }

  return PLAIN_ORIGIN_LABELS[origin];
}

export function buildFieldProvenanceRecord(params: {
  fieldKey: string;
  origin: FieldOriginType;
  sourceDocumentId?: string | null;
  sourceDocumentType?: string | null;
  sourceDocumentVersion?: number | null;
  sourcePage?: number | null;
  extractionMethod?: string | null;
  derivationRule?: string | null;
  derivedFromFieldKeys?: string[];
  referenceRegistryVersion?: string | null;
  actorUserId?: string | null;
  actorRole?: 'applicant' | 'system' | 'staff';
  confirmedAt?: string | null;
  recordedAt?: string;
  revision?: number;
}): FieldProvenanceRecord {
  return {
    fieldKey: params.fieldKey,
    origin: params.origin,
    applicantPlainLabel: getPlainOriginLabel(
      params.origin,
      params.sourceDocumentType,
      params.fieldKey,
    ),
    sourceDocumentId: params.sourceDocumentId ?? null,
    sourceDocumentType: params.sourceDocumentType ?? null,
    sourceDocumentVersion: params.sourceDocumentVersion ?? null,
    sourcePage: params.sourcePage ?? null,
    extractionMethod: params.extractionMethod ?? null,
    derivationRule: params.derivationRule ?? null,
    derivedFromFieldKeys: params.derivedFromFieldKeys ?? [],
    referenceRegistryVersion: params.referenceRegistryVersion ?? null,
    ruleVersion: RECONCILIATION_RULES_VERSION,
    recordedAt: params.recordedAt ?? new Date().toISOString(),
    actorUserId: params.actorUserId ?? null,
    actorRole: params.actorRole ?? 'system',
    confirmedAt: params.confirmedAt ?? null,
    revision: params.revision ?? 1,
  };
}
