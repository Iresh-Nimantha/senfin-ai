import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { ValidatorOutcome } from './field-validator';
import type { ValidationContext } from './types';

export const REQUIRED_CONFIRMATION_CATEGORIES: readonly FieldCategory[] = [
  'personal',
  'contact',
  'residential_address',
  'correspondence_address',
  'bank',
  'employment',
  'financial',
  'compliance',
];

export function validateCategoryConfirmationIntegrity(ctx: ValidationContext): ValidatorOutcome {
  const unconfirmed: string[] = [];
  const invalidated: string[] = [];

  for (const cat of REQUIRED_CONFIRMATION_CATEGORIES) {
    const rec = ctx.confirmations[cat];
    if (rec?.isInvalidated) {
      invalidated.push(cat);
    } else if (!rec?.confirmed || !rec.snapshotHash) {
      unconfirmed.push(cat);
    }
  }

  if (invalidated.length > 0) {
    return {
      status: 'failed',
      rootCauseKey: `invalidated_categories:${invalidated.sort().join(',')}`,
      technicalReasonCode: 'CATEGORY_CONFIRMATION_INVALIDATED',
      message: {
        en: `Previous confirmation invalidated after changes in: ${invalidated.join(', ').replace(/_/g, ' ')}. Please re-confirm.`,
        si: `වෙනස්කම් නිසා පෙර තහවුරු කිරීම අවලංගු විය: ${invalidated.join(', ').replace(/_/g, ' ')}.`,
        ta: `மாற்றங்கள் காரணமாக முந்தைய உறுதிப்படுத்தல் ரத்தானது: ${invalidated.join(', ').replace(/_/g, ' ')}.`,
      },
    };
  }

  if (unconfirmed.length > 0) {
    return {
      status: 'failed',
      rootCauseKey: `unconfirmed_categories:${unconfirmed.sort().join(',')}`,
      technicalReasonCode: 'CATEGORIES_NOT_CONFIRMED',
      message: {
        en: `Remaining category confirmation(s) needed: ${unconfirmed.length}.`,
        si: `තහවුරු කිරීමට ඉතිරි කාණ්ඩ: ${unconfirmed.length}.`,
        ta: `உறுதிப்படுத்த வேண்டிய பிரிவுகள்: ${unconfirmed.length}.`,
      },
    };
  }

  return {
    status: 'passed',
    technicalReasonCode: 'ALL_REQUIRED_CATEGORIES_CONFIRMED',
    message: {
      en: 'All required categories have valid confirmed snapshots.',
      si: 'සියලු අවශ්‍ය කාණ්ඩ වලංගු ලෙස තහවුරු කර ඇත.',
      ta: 'அனைத்து தேவையான பிரிவுகளும் உறுதிப்படுத்தப்பட்டுள்ளன.',
    },
  };
}

export function validateNoAutoConsent(ctx: ValidationContext): ValidatorOutcome {
  if (!ctx.consentsAcceptedKeys.includes('cds_terms_consent')) {
    return {
      status: 'pending',
      rootCauseKey: 'pending_consent:cds_terms_consent',
      fieldKeys: ['cds_terms_consent'],
      technicalReasonCode: 'FINAL_CONSENT_PENDING_PHASE_15',
      message: {
        en: 'Final CDS terms consent is never pre-accepted and is collected explicitly during Phase 15 review.',
        si: 'අවසන් CDS කැමැත්ත අදියර 15 සමාලෝචනයේදී පැහැදිලිව ලබා ගනී.',
        ta: 'இறுதி CDS சம்மதம் நிலை 15 மதிப்பாய்வில் வெளிப்படையாகப் பெறப்படும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['cds_terms_consent'],
    technicalReasonCode: 'FINAL_CONSENT_RECORDED',
    message: {
      en: 'Explicit final consent recorded.',
      si: 'අවසන් කැමැත්ත සටහන් කර ඇත.',
      ta: 'இறுதி சம்மதம் பதிவு செய்யப்பட்டுள்ளது.',
    },
  };
}
