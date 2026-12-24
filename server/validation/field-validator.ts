import { listApprovedBanks } from '../reconciliation/bank-reference-service';
import { listBranchesForBank } from '../reconciliation/branch-reference-service';
import { validateIsoOrRawDate } from '../reconciliation/date-validator';
import type { LocalizedText, ValidationContext, ValidationOutcomeStatus } from './types';

export interface ValidatorOutcome {
  status: ValidationOutcomeStatus;
  rootCauseKey?: string;
  fieldKeys?: string[];
  documentIds?: string[];
  technicalReasonCode: string;
  message: LocalizedText;
  maskedValueHint?: string | null;
}

const SL_NIC_OLD_RE = /^[0-9]{9}[VXvx]$/;
const SL_NIC_NEW_RE = /^[0-9]{12}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DIGITS_ONLY_RE = /^[0-9]+$/;

function strVal(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  return '';
}

export function validateRequiredConfirmedField(
  ctx: ValidationContext,
  targetFieldKeys: string[],
): ValidatorOutcome {
  const missing: string[] = [];
  const unconfirmed: string[] = [];
  const conflicting: string[] = [];

  for (const key of targetFieldKeys) {
    const f = ctx.fields[key];
    const v = strVal(f?.value);
    if (!v) {
      missing.push(key);
    } else if (f?.hasConflict) {
      conflicting.push(key);
    } else if (!f?.isConfirmed) {
      unconfirmed.push(key);
    }
  }

  if (conflicting.length > 0) {
    return {
      status: 'failed',
      rootCauseKey: `conflict:${conflicting.sort().join(',')}`,
      fieldKeys: conflicting,
      technicalReasonCode: 'FIELD_CONFLICT_UNRESOLVED',
      message: {
        en: `Conflicting evidence needs resolution for: ${conflicting.join(', ')}.`,
        si: `ගැටුම්කාරී තොරතුරු විසඳිය යුතුය: ${conflicting.join(', ')}.`,
        ta: `முரண்பட்ட தகவல்களைத் தீர்க்க வேண்டும்: ${conflicting.join(', ')}.`,
      },
    };
  }

  if (missing.length > 0) {
    return {
      status: 'failed',
      rootCauseKey: `missing:${missing.sort().join(',')}`,
      fieldKeys: missing,
      technicalReasonCode: 'REQUIRED_FIELD_MISSING',
      message: {
        en: `Required information is missing: ${missing.join(', ').replace(/_/g, ' ')}.`,
        si: `අවශ්‍ය තොරතුරු අඩුයි: ${missing.join(', ').replace(/_/g, ' ')}.`,
        ta: `தேவையான தகவல் இல்லை: ${missing.join(', ').replace(/_/g, ' ')}.`,
      },
    };
  }

  if (unconfirmed.length > 0) {
    return {
      status: 'failed',
      rootCauseKey: `unconfirmed:${unconfirmed.sort().join(',')}`,
      fieldKeys: unconfirmed,
      technicalReasonCode: 'VALUE_AWAITING_CONFIRMATION',
      message: {
        en: `Please explicitly confirm the entered/suggested value for: ${unconfirmed.join(', ').replace(/_/g, ' ')}.`,
        si: `ඇතුළත් කළ අගය තහවුරු කරන්න: ${unconfirmed.join(', ').replace(/_/g, ' ')}.`,
        ta: `உள்ளிட்ட மதிப்பை உறுதிப்படுத்தவும்: ${unconfirmed.join(', ').replace(/_/g, ' ')}.`,
      },
    };
  }

  return {
    status: 'passed',
    fieldKeys: targetFieldKeys,
    technicalReasonCode: 'FIELD_PRESENT_CONFIRMED',
    message: {
      en: 'Required value provided and confirmed.',
      si: 'අවශ්‍ය අගය සපයා තහවුරු කර ඇත.',
      ta: 'தேவையான மதிப்பு வழங்கப்பட்டு உறுதிப்படுத்தப்பட்டது.',
    },
  };
}

export function validateNicFormat(ctx: ValidationContext): ValidatorOutcome {
  const field = ctx.fields['nic_number'];
  const val = strVal(field?.value);
  if (!val) {
    return {
      status: 'failed',
      rootCauseKey: 'missing:nic_number',
      fieldKeys: ['nic_number'],
      technicalReasonCode: 'NIC_MISSING',
      message: {
        en: 'Sri Lankan NIC number is required.',
        si: 'ශ්‍රී ලංකා ජාතික හැඳුනුම්පත් අංකය අවශ්‍යයි.',
        ta: 'இலங்கை தேசிய அடையாள அட்டை எண் அவசியம்.',
      },
    };
  }
  if (!SL_NIC_OLD_RE.test(val) && !SL_NIC_NEW_RE.test(val)) {
    return {
      status: 'failed',
      rootCauseKey: 'invalid:nic_number',
      fieldKeys: ['nic_number'],
      technicalReasonCode: 'NIC_INVALID_FORMAT',
      maskedValueHint: field?.maskedValue ?? null,
      message: {
        en: 'NIC number must be 12 digits or 9 digits followed by V/X.',
        si: 'ජා.හැ. අංකය ඉලක්කම් 12ක් හෝ V/X සමඟ ඉලක්කම් 9ක් විය යුතුය.',
        ta: 'அடையாள அட்டை எண் 12 இலக்கங்கள் அல்லது V/X கொண்ட 9 இலக்கங்களாக இருக்க வேண்டும்.',
      },
    };
  }
  if (field?.hasConflict) {
    return {
      status: 'failed',
      rootCauseKey: 'conflict:nic_number',
      fieldKeys: ['nic_number'],
      technicalReasonCode: 'NIC_CONFLICT',
      maskedValueHint: field.maskedValue,
      message: {
        en: 'Conflicting NIC readings need explicit resolution.',
        si: 'වෙනස් ජා.හැ. අංක පාඨන විසඳිය යුතුය.',
        ta: 'முரண்பட்ட அடையாள அட்டை எண்களைத் தீர்க்க வேண்டும்.',
      },
    };
  }
  if (!field?.isConfirmed) {
    return {
      status: 'failed',
      rootCauseKey: 'unconfirmed:nic_number',
      fieldKeys: ['nic_number'],
      technicalReasonCode: 'NIC_UNCONFIRMED',
      maskedValueHint: field?.maskedValue ?? null,
      message: {
        en: 'Please confirm your NIC number before completing this section.',
        si: 'මෙම කොටස සම්පූර්ණ කිරීමට පෙර ජා.හැ. අංකය තහවුරු කරන්න.',
        ta: 'இந்த பகுதியை முடிப்பதற்கு முன் அடையாள அட்டை எண்ணை உறுதிப்படுத்தவும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['nic_number'],
    technicalReasonCode: 'NIC_VALID_CONFIRMED',
    maskedValueHint: field.maskedValue,
    message: {
      en: 'NIC format valid and confirmed.',
      si: 'ජා.හැ. අංකය වලංගු සහ තහවුරු කර ඇත.',
      ta: 'அடையாள அட்டை எண் செல்லுபடியாகும் மற்றும் உறுதிப்படுத்தப்பட்டது.',
    },
  };
}

export function validateIdentifierString(
  ctx: ValidationContext,
  targetFieldKeys: string[],
): ValidatorOutcome {
  const fieldKey = targetFieldKeys[0] ?? 'dividend_bank_account';
  const field = ctx.fields[fieldKey];
  const raw = field?.value;
  if (raw === null || raw === undefined || raw === '') {
    return {
      status: 'failed',
      rootCauseKey: `missing:${fieldKey}`,
      fieldKeys: [fieldKey],
      technicalReasonCode: 'IDENTIFIER_MISSING',
      message: {
        en: 'Bank account number is required for dividend instructions.',
        si: 'ලාභාංශ ගෙවීම් සඳහා බැංකු ගිණුම් අංකය අවශ්‍යයි.',
        ta: 'ஈவுத்தொகைக்கு வங்கி கணக்கு எண் அவசியம்.',
      },
    };
  }
  if (typeof raw !== 'string') {
    return {
      status: 'failed',
      rootCauseKey: `invalid:${fieldKey}`,
      fieldKeys: [fieldKey],
      technicalReasonCode: 'IDENTIFIER_NOT_STRING',
      message: {
        en: 'Account number must be stored strictly as text to preserve leading zeros.',
        si: 'මුල් බිංදු සුරැකීමට ගිණුම් අංකය පෙළක් ලෙස ඇතුළත් කළ යුතුය.',
        ta: 'முன்னணி பூஜ்ஜியங்களைப் பாதுகாக்க கணக்கு எண் உரையாக இருக்க வேண்டும்.',
      },
    };
  }
  const cleaned = raw.trim();
  if (/e\+/i.test(cleaned) || !DIGITS_ONLY_RE.test(cleaned) || cleaned.length < 4 || cleaned.length > 30) {
    return {
      status: 'failed',
      rootCauseKey: `invalid:${fieldKey}`,
      fieldKeys: [fieldKey],
      technicalReasonCode: 'IDENTIFIER_INVALID_DIGITS',
      maskedValueHint: field?.maskedValue ?? null,
      message: {
        en: 'Account number must contain exact digits only (preserving any leading zeros).',
        si: 'ගිණුම් අංකයේ ඉලක්කම් පමණක් තිබිය යුතුය.',
        ta: 'கணக்கு எண்ணில் இலக்கங்கள் மட்டுமே இருக்க வேண்டும்.',
      },
    };
  }
  if (!field?.isConfirmed) {
    return {
      status: 'failed',
      rootCauseKey: `unconfirmed:${fieldKey}`,
      fieldKeys: [fieldKey],
      technicalReasonCode: 'IDENTIFIER_UNCONFIRMED',
      maskedValueHint: field?.maskedValue ?? null,
      message: {
        en: 'Please explicitly confirm your bank account number.',
        si: 'කරුණාකර ඔබගේ බැංකු ගිණුම් අංකය තහවුරු කරන්න.',
        ta: 'உங்கள் வங்கி கணக்கு எண்ணை உறுதிப்படுத்தவும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: [fieldKey],
    technicalReasonCode: 'IDENTIFIER_VALID',
    maskedValueHint: field.maskedValue,
    message: {
      en: 'Account number stored cleanly as text digits.',
      si: 'ගිණුම් අංකය නිවැරදිව ඉලක්කම් පෙළක් ලෙස සුරැකී ඇත.',
      ta: 'கணக்கு எண் இலக்க உரையாக சரியாகச் சேமிக்கப்பட்டுள்ளது.',
    },
  };
}

export function validateEmailFormat(ctx: ValidationContext): ValidatorOutcome {
  const field = ctx.fields['email_address'];
  const email = strVal(field?.value) || strVal(ctx.authenticatedEmail);
  if (!email) {
    return {
      status: 'failed',
      rootCauseKey: 'missing:email_address',
      fieldKeys: ['email_address'],
      technicalReasonCode: 'EMAIL_MISSING',
      message: {
        en: 'A contact email address is required.',
        si: 'විද්‍යුත් තැපැල් ලිපිනයක් අවශ්‍යයි.',
        ta: 'தொடர்பு மின்னஞ்சல் முகவரி அவசியம்.',
      },
    };
  }
  if (!EMAIL_RE.test(email)) {
    return {
      status: 'failed',
      rootCauseKey: 'invalid:email_address',
      fieldKeys: ['email_address'],
      technicalReasonCode: 'EMAIL_INVALID_FORMAT',
      message: {
        en: 'Enter a valid email address format.',
        si: 'වලංගු විද්‍යුත් තැපැල් ලිපිනයක් ඇතුළත් කරන්න.',
        ta: 'செல்லுபடியாகும் மின்னஞ்சல் முகவரியை உள்ளிடவும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['email_address'],
    technicalReasonCode: 'EMAIL_VALID',
    message: {
      en: 'Valid contact email present.',
      si: 'වලංගු විද්‍යුත් තැපැල් ලිපිනයක් ඇත.',
      ta: 'செல்லுபடியாகும் மின்னஞ்சல் உள்ளது.',
    },
  };
}

export function validatePhoneOtpVerified(ctx: ValidationContext): ValidatorOutcome {
  if (ctx.phoneVerificationRequired === false) {
    return {
      status: 'not_applicable',
      fieldKeys: ['verified_phone_number'],
      technicalReasonCode: 'PHONE_OTP_DISABLED',
      message: { en: 'Phone OTP is disabled.', si: 'SMS OTP අක්‍රියයි.', ta: 'SMS OTP முடக்கப்பட்டுள்ளது.' },
    };
  }
  if (!ctx.phoneVerified || !ctx.phoneNumber) {
    return {
      status: 'failed',
      rootCauseKey: 'otp_required:verified_phone_number',
      fieldKeys: ['verified_phone_number'],
      technicalReasonCode: 'PHONE_OTP_NOT_VERIFIED',
      message: {
        en: 'Sri Lankan mobile number must be verified via SMS OTP.',
        si: 'ශ්‍රී ලංකා ජංගම දුරකථන අංකය SMS OTP මගින් තහවුරු කළ යුතුය.',
        ta: 'இலங்கை கைபேசி எண் SMS OTP மூலம் சரிபார்க்கப்பட வேண்டும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['verified_phone_number'],
    technicalReasonCode: 'PHONE_OTP_VERIFIED',
    maskedValueHint: ctx.fields['verified_phone_number']?.maskedValue ?? null,
    message: {
      en: 'Mobile ownership verified via SMS OTP.',
      si: 'SMS OTP මගින් දුරකථන අංකය තහවුරු වී ඇත.',
      ta: 'SMS OTP மூலம் கைபேசி எண் சரிபார்க்கப்பட்டது.',
    },
  };
}

export function validateIsoDateField(
  ctx: ValidationContext,
  targetFieldKeys: string[],
): ValidatorOutcome {
  const fieldKey = targetFieldKeys[0] ?? 'date_of_birth';
  const field = ctx.fields[fieldKey];
  const raw = strVal(field?.value);
  if (!raw) {
    return {
      status: 'failed',
      rootCauseKey: `missing:${fieldKey}`,
      fieldKeys: [fieldKey],
      technicalReasonCode: 'DATE_MISSING',
      message: {
        en: 'Date of birth is required.',
        si: 'උපන් දිනය අවශ්‍යයි.',
        ta: 'பிறந்த தேதி அவசியம்.',
      },
    };
  }
  const check = validateIsoOrRawDate(raw);
  if (!check.valid) {
    return {
      status: 'failed',
      rootCauseKey: `invalid:${fieldKey}`,
      fieldKeys: [fieldKey],
      technicalReasonCode: 'DATE_INVALID_CALENDAR',
      message: {
        en: 'Provide a valid calendar date (YYYY-MM-DD).',
        si: 'වලංගු දිනයක් ඇතුළත් කරන්න (YYYY-MM-DD).',
        ta: 'செல்லுபடியாகும் தேதியை உள்ளிடவும் (YYYY-MM-DD).',
      },
    };
  }
  if (!field?.isConfirmed) {
    return {
      status: 'failed',
      rootCauseKey: `unconfirmed:${fieldKey}`,
      fieldKeys: [fieldKey],
      technicalReasonCode: 'DATE_UNCONFIRMED',
      message: {
        en: 'Please confirm your date of birth.',
        si: 'ඔබගේ උපන් දිනය තහවුරු කරන්න.',
        ta: 'உங்கள் பிறந்த தேதியை உறுதிப்படுத்தவும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: [fieldKey],
    technicalReasonCode: 'DATE_VALID',
    message: {
      en: 'Date format valid and confirmed.',
      si: 'දිනය වලංගු සහ තහවුරු කර ඇත.',
      ta: 'தேதி செல்லுபடியாகும் மற்றும் உறுதிப்படுத்தப்பட்டது.',
    },
  };
}

export function validateBankReferenceCheck(ctx: ValidationContext): ValidatorOutcome {
  const bankName = strVal(ctx.fields['bank_name']?.value);
  const banksResult = listApprovedBanks();
  const banks = banksResult.banks;
  if (banks.length === 0) {
    return {
      status: 'pending',
      rootCauseKey: 'pending_seed:bank_reference_directory',
      fieldKeys: ['bank_name'],
      technicalReasonCode: 'BANK_REGISTRY_PENDING_SEED',
      message: {
        en: 'Official Sri Lankan bank directory is pending approved import; entered bank name is kept for review.',
        si: 'නිල බැංකු නාමාවලිය තවමත් ආයාත කර නොමැත; ඔබ ඇතුළත් කළ නම සමාලෝචනයට තබා ඇත.',
        ta: 'அதிகாரப்பூர்வ வங்கிப் பட்டியல் இன்னும் ஏற்றப்படவில்லை; உள்ளிடப்பட்ட பெயர் மதிப்பாய்வுக்கு வைக்கப்பட்டுள்ளது.',
      },
    };
  }
  if (!bankName) {
    return {
      status: 'pending',
      fieldKeys: ['bank_name'],
      technicalReasonCode: 'BANK_NAME_EMPTY',
      message: {
        en: 'Select a bank from the approved directory.',
        si: 'අනුමත නාමාවලියෙන් බැංකුවක් තෝරන්න.',
        ta: 'அங்கீகரிக்கப்பட்ட பட்டியலிலிருந்து வங்கியைத் தேர்ந்தெடுக்கவும்.',
      },
    };
  }
  const match = banks.find(
    (b) =>
      b.officialName.toLowerCase() === bankName.toLowerCase() ||
      b.bankCode === bankName ||
      b.bankId === bankName,
  );
  if (!match) {
    return {
      status: 'requires_review',
      rootCauseKey: 'review:bank_name',
      fieldKeys: ['bank_name'],
      technicalReasonCode: 'BANK_NOT_IN_APPROVED_REGISTRY',
      message: {
        en: 'Entered bank name was not found in the approved directory and requires staff verification.',
        si: 'ඇතුළත් කළ බැංකු නම අනුමත නාමාවලියේ හමු නොවූ අතර සමාලෝචනය අවශ්‍යයි.',
        ta: 'உள்ளிடப்பட்ட வங்கிப் பெயர் அங்கீகரிக்கப்பட்ட பட்டியலில் இல்லை; மதிப்பாய்வு தேவை.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['bank_name'],
    technicalReasonCode: 'BANK_REFERENCE_MATCHED',
    message: {
      en: 'Bank matches the approved reference directory.',
      si: 'බැංකුව අනුමත නාමාවලියට ගැලපේ.',
      ta: 'வங்கி அங்கீகரிக்கப்பட்ட பட்டியலுடன் பொருந்துகிறது.',
    },
  };
}

export function validateBankBranchMembership(ctx: ValidationContext): ValidatorOutcome {
  const bankVal = strVal(ctx.fields['bank_name']?.value);
  const branchVal = strVal(ctx.fields['bank_branch']?.value);
  if (!bankVal || !branchVal) {
    return {
      status: 'not_applicable',
      fieldKeys: ['bank_name', 'bank_branch'],
      technicalReasonCode: 'BANK_OR_BRANCH_EMPTY',
      message: {
        en: 'Branch pairing check runs once both bank and branch are supplied.',
        si: 'බැංකුව සහ ශාඛාව දෙකම සපයා ඇති විට පරීක්ෂාව ක්‍රියාත්මක වේ.',
        ta: 'வங்கி மற்றும் கிளை இரண்டும் வழங்கப்பட்ட பின்னரே சரிபார்ப்பு இயங்கும்.',
      },
    };
  }
  const banksResult = listApprovedBanks();
  const banks = banksResult.banks;
  if (banks.length === 0) {
    return {
      status: 'pending',
      rootCauseKey: 'pending_seed:bank_branch_directory',
      fieldKeys: ['bank_name', 'bank_branch'],
      technicalReasonCode: 'BRANCH_REGISTRY_PENDING_SEED',
      message: {
        en: 'Official bank/branch mapping is pending approved import; pairing preserved for broker review.',
        si: 'නිල බැංකු/ශාඛා සිතියම අනුමැතිය අපේක්ෂිතයි.',
        ta: 'அதிகாரப்பூர்வ வங்கி/கிளைப் பட்டியல் ஒப்புதலுக்குக் காத்திருக்கிறது.',
      },
    };
  }
  const bank = banks.find(
    (b) => b.bankId === bankVal || b.officialName.toLowerCase() === bankVal.toLowerCase(),
  );
  if (!bank) {
    return {
      status: 'requires_review',
      rootCauseKey: 'review:bank_branch_pairing',
      fieldKeys: ['bank_name', 'bank_branch'],
      technicalReasonCode: 'BANK_PARENT_UNRESOLVED',
      message: {
        en: 'Cannot verify branch ownership because the selected bank is pending directory review.',
        si: 'තෝරාගත් බැංකුව තහවුරු වී නොමැති නිසා ශාඛාව සමාලෝචනයට යොමු කෙරේ.',
        ta: 'தேர்ந்தெடுக்கப்பட்ட வங்கி உறுதி செய்யப்படாததால் கிளை மதிப்பாய்வுக்கு அனுப்பப்படுகிறது.',
      },
    };
  }
  const branchResult = listBranchesForBank(bank.bankId);
  const ok = branchResult.branches.some(
    (br) => br.branchId === branchVal || br.officialName.toLowerCase() === branchVal.toLowerCase(),
  );
  if (!ok) {
    return {
      status: 'failed',
      rootCauseKey: 'invalid:bank_branch',
      fieldKeys: ['bank_branch'],
      technicalReasonCode: 'BRANCH_BANK_MISMATCH',
      message: {
        en: 'Selected branch does not belong to the chosen bank.',
        si: 'තෝරාගත් ශාඛාව තෝරාගත් බැංකුවට අයත් නොවේ.',
        ta: 'தேர்ந்தெடுக்கப்பட்ட கிளை தேர்ந்தெடுக்கப்பட்ட வங்கிக்கு சொந்தமானதல்ல.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['bank_name', 'bank_branch'],
    technicalReasonCode: 'BRANCH_MEMBERSHIP_VALID',
    message: {
      en: 'Branch belongs to the selected bank.',
      si: 'ශාඛාව තෝරාගත් බැංකුවට අයත් වේ.',
      ta: 'கிளை தேர்ந்தெடுக்கப்பட்ட வங்கிக்கு சொந்தமானது.',
    },
  };
}
