import type { ValidatorOutcome } from './field-validator';
import type { ValidationContext } from './types';

export function validateTinNoNicInference(ctx: ValidationContext): ValidatorOutcome {
  const tin = ctx.fields['tin_number'];
  const nic = ctx.fields['nic_number'];
  if (!tin || tin.value === null || tin.value === undefined || tin.value === '') {
    return {
      status: 'not_applicable',
      fieldKeys: ['tin_number'],
      technicalReasonCode: 'TIN_EMPTY',
      message: {
        en: 'TIN is not currently provided; never inferred from NIC.',
        si: 'TIN අංකය සපයා නැත; ජා.හැ. අංකයෙන් කිසිවිටෙක අනුමාන නොකෙරේ.',
        ta: 'TIN வழங்கப்படவில்லை; அடையாள அட்டையிலிருந்து ஒருபோதும் ஊகிக்கப்படாது.',
      },
    };
  }
  if (tin.origin === 'deterministic_derivation') {
    return {
      status: 'failed',
      rootCauseKey: 'invalid_origin:tin_number',
      fieldKeys: ['tin_number'],
      technicalReasonCode: 'TIN_INFERRED_FROM_DERIVATION_BLOCKED',
      message: {
        en: 'TIN cannot be derived automatically from NIC or other fields. Enter it manually or upload official TIN evidence.',
        si: 'TIN අංකය ජා.හැ. අංකයෙන් ස්වයංක්‍රීයව ගත නොහැක.',
        ta: 'TIN எண்ணை அடையாள அட்டையிலிருந்து தானாகப் பெற முடியாது.',
      },
    };
  }
  const tinVal = typeof tin.value === 'string' ? tin.value.trim() : '';
  const nicVal = typeof nic?.value === 'string' ? nic.value.trim() : '';
  if (tinVal && nicVal && tinVal.toUpperCase() === nicVal.toUpperCase() && tin.origin !== 'applicant_entered' && tin.origin !== 'document_extracted') {
    return {
      status: 'failed',
      rootCauseKey: 'invalid_origin:tin_matches_nic_auto',
      fieldKeys: ['tin_number'],
      technicalReasonCode: 'TIN_NIC_CLONE_BLOCKED',
      message: {
        en: 'TIN must be verified separately from NIC.',
        si: 'TIN අංකය ජා.හැ. අංකයෙන් වෙනම තහවුරු කළ යුතුය.',
        ta: 'TIN எண் அடையாள அட்டையிலிருந்து தனியாகச் சரிபார்க்கப்பட வேண்டும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['tin_number'],
    technicalReasonCode: 'TIN_SOURCE_VALID',
    maskedValueHint: tin.maskedValue,
    message: {
      en: 'TIN source is applicant-provided or official evidence.',
      si: 'TIN මූලාශ්‍රය වලංගුයි.',
      ta: 'TIN ஆதாரம் செல்லுபடியாகும்.',
    },
  };
}

export function validateTinPendingOfficialRule(): ValidatorOutcome {
  return {
    status: 'pending',
    rootCauseKey: 'pending_rule:tin_official_applicability',
    fieldKeys: ['tin_number'],
    technicalReasonCode: 'TIN_OFFICIAL_RULES_PENDING_CONFIRMATION',
    message: {
      en: 'Official Sri Lankan TIN mandatory applicability and format validation rules await confirmation.',
      si: 'නිල TIN අනිවාර්ය නීති සහ ආකෘති තහවුරු කිරීම අපේක්ෂිතයි.',
      ta: 'அதிகாரப்பூர்வ TIN கட்டாய விதிகள் மற்றும் வடிவச் சரிபார்ப்பு ஒப்புதலுக்குக் காத்திருக்கின்றன.',
    },
  };
}
