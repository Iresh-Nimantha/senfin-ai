import type { ValidatorOutcome } from './field-validator';
import type { ValidationContext } from './types';

function strVal(ctx: ValidationContext, fieldKey: string): string {
  const v = ctx.fields[fieldKey]?.value;
  return typeof v === 'string' ? v.trim() : '';
}

export function validateCorrespondenceAddressCross(ctx: ValidationContext): ValidatorOutcome {
  const rawSame = ctx.fields['correspondence_same_as_residential']?.value;
  const isSame = rawSame === true || rawSame === 'same' || rawSame === 'yes';
  const isDiff = rawSame === false || rawSame === 'different' || rawSame === 'no';

  if (!isSame && !isDiff) {
    return {
      status: 'failed',
      rootCauseKey: 'missing:correspondence_same_as_residential',
      fieldKeys: ['correspondence_same_as_residential'],
      technicalReasonCode: 'CORRESPONDENCE_CHOICE_REQUIRED',
      message: {
        en: 'Please specify whether your correspondence address is the same as your residential address.',
        si: 'ඔබගේ ලිපි හුවමාරු ලිපිනය පදිංචි ලිපිනයමද යන්න සඳහන් කරන්න.',
        ta: 'தொடர்பு முகவரி வசிப்பிட முகவரியேதானா என்பதைக் குறிப்பிடவும்.',
      },
    };
  }

  if (isSame) {
    return {
      status: 'passed',
      fieldKeys: ['correspondence_same_as_residential'],
      technicalReasonCode: 'CORRESPONDENCE_SAME_AS_RESIDENTIAL',
      message: {
        en: 'Correspondence address mirrors confirmed residential address.',
        si: 'ලිපි හුවමාරු ලිපිනය පදිංචි ලිපිනයම ලෙස සකසා ඇත.',
        ta: 'தொடர்பு முகவரி வசிப்பிட முகவரியாக அமைக்கப்பட்டுள்ளது.',
      },
    };
  }

  const line1 = strVal(ctx, 'correspondence_address_line1');
  if (!line1) {
    return {
      status: 'failed',
      rootCauseKey: 'missing:correspondence_address_line1',
      fieldKeys: ['correspondence_address_line1'],
      technicalReasonCode: 'CORRESPONDENCE_ADDRESS_MISSING',
      message: {
        en: 'Enter your separate correspondence address line 1.',
        si: 'ඔබගේ වෙනම ලිපි හුවමාරු ලිපිනය ඇතුළත් කරන්න.',
        ta: 'உங்கள் தனித் தொடர்பு முகவரியை உள்ளிடவும்.',
      },
    };
  }

  return {
    status: 'passed',
    fieldKeys: ['correspondence_same_as_residential', 'correspondence_address_line1'],
    technicalReasonCode: 'CORRESPONDENCE_ADDRESS_COMPLETE',
    message: {
      en: 'Separate correspondence address provided.',
      si: 'වෙනම ලිපි හුවමාරු ලිපිනය සපයා ඇත.',
      ta: 'தனித் தொடர்பு முகவரி வழங்கப்பட்டுள்ளது.',
    },
  };
}

export function validateEmploymentDetailsCross(ctx: ValidationContext): ValidatorOutcome {
  const status = strVal(ctx, 'employment_status').toLowerCase();
  if (!status) {
    return {
      status: 'failed',
      rootCauseKey: 'missing:employment_status',
      fieldKeys: ['employment_status'],
      technicalReasonCode: 'EMPLOYMENT_STATUS_MISSING',
      message: {
        en: 'Select your employment status explicitly.',
        si: 'ඔබගේ රැකියා තත්ත්වය පැහැදිලිව තෝරන්න.',
        ta: 'உங்கள் வேலைவாய்ப்பு நிலையை வெளிப்படையாகத் தேர்ந்தெடுக்கவும்.',
      },
    };
  }

  if (status === 'employed' && !strVal(ctx, 'employer_name')) {
    return {
      status: 'failed',
      rootCauseKey: 'missing:employer_name',
      fieldKeys: ['employer_name'],
      technicalReasonCode: 'EMPLOYER_NAME_REQUIRED',
      message: {
        en: 'Employer name is required when employment status is Employed.',
        si: 'රැකියාවේ නියුතු නම් සේවායෝජකයාගේ නම අවශ්‍යයි.',
        ta: 'வேலை செய்பவராக இருப்பின் நிறுவனத்தின் பெயர் அவசியம்.',
      },
    };
  }

  if (status === 'self_employed' && !strVal(ctx, 'business_name')) {
    return {
      status: 'failed',
      rootCauseKey: 'missing:business_name',
      fieldKeys: ['business_name'],
      technicalReasonCode: 'BUSINESS_NAME_REQUIRED',
      message: {
        en: 'Business or practice name is required when self-employed.',
        si: 'ස්වයං රැකියාවක නියුතු නම් ව්‍යාපාර නම අවශ්‍යයි.',
        ta: 'சுயதொழில் செய்பவராக இருப்பின் வணிகப் பெயர் அவசியம்.',
      },
    };
  }

  return {
    status: 'passed',
    fieldKeys: ['employment_status'],
    technicalReasonCode: 'EMPLOYMENT_DETAILS_COMPLETE',
    message: {
      en: 'Employment status and required follow-up details provided.',
      si: 'රැකියා තත්ත්වය සහ අමතර විස්තර සපයා ඇත.',
      ta: 'வேலைவாய்ப்பு நிலை மற்றும் தொடர் விவரங்கள் வழங்கப்பட்டுள்ளன.',
    },
  };
}

export function validateNicDobConsistency(ctx: ValidationContext): ValidatorOutcome {
  const nic = strVal(ctx, 'nic_number');
  const dob = strVal(ctx, 'date_of_birth');
  if (!nic || !dob) {
    return {
      status: 'not_applicable',
      fieldKeys: ['nic_number', 'date_of_birth'],
      technicalReasonCode: 'NIC_OR_DOB_MISSING_FOR_CROSSCHECK',
      message: {
        en: 'NIC/DOB cross-check runs once both values are entered.',
        si: 'ජා.හැ. සහ උපන් දිනය දෙකම ඇතුළත් කළ පසු මෙය සසඳනු ලැබේ.',
        ta: 'அடையாள அட்டை மற்றும் பிறந்த தேதி இரண்டும் உள்ளிடப்பட்ட பின்னரே ஒப்பிடப்படும்.',
      },
    };
  }

  let nicYear: number | null = null;
  if (/^[0-9]{12}$/.test(nic)) {
    nicYear = Number.parseInt(nic.slice(0, 4), 10);
  } else if (/^[0-9]{9}[VXvx]$/.test(nic)) {
    nicYear = 1900 + Number.parseInt(nic.slice(0, 2), 10);
  }

  const dobMatch = /^(\d{4})-\d{2}-\d{2}$/.exec(dob);
  const dobYear = dobMatch ? Number.parseInt(dobMatch[1]!, 10) : null;
  if (!nicYear || !dobYear) {
    return {
      status: 'not_applicable',
      fieldKeys: ['nic_number', 'date_of_birth'],
      technicalReasonCode: 'NIC_OR_DOB_FORMAT_UNAVAILABLE',
      message: {
        en: 'Waiting for valid NIC and ISO date formats.',
        si: 'වලංගු ජා.හැ. සහ උපන් දින ආකෘති බලාපොරොත්තුවෙන් පවතී.',
        ta: 'செல்லுபடியாகும் வடிவங்களுக்காகக் காத்திருக்கிறது.',
      },
    };
  }

  if (nicYear !== dobYear) {
    return {
      status: 'warning',
      rootCauseKey: 'mismatch:nic_dob_year',
      fieldKeys: ['nic_number', 'date_of_birth'],
      technicalReasonCode: 'NIC_DOB_YEAR_MISMATCH',
      message: {
        en: 'The birth year encoded in your NIC does not match your entered date of birth. Please double-check both.',
        si: 'ජා.හැ. අංකයේ උපන් වර්ෂය සහ ඔබගේ උපන් දිනය නොගැලපේ. කරුණාකර දෙකම පරීක්ෂා කරන්න.',
        ta: 'அடையாள அட்டையில் உள்ள பிறப்பு ஆண்டும் பிறந்த தேதியும் பொருந்தவில்லை. இரண்டையும் சரிபார்க்கவும்.',
      },
    };
  }

  return {
    status: 'passed',
    fieldKeys: ['nic_number', 'date_of_birth'],
    technicalReasonCode: 'NIC_DOB_YEAR_ALIGNED',
    message: {
      en: 'NIC birth year aligns with declared date of birth.',
      si: 'ජා.හැ. උපන් වර්ෂය සහ උපන් දිනය ගැලපේ.',
      ta: 'அடையாள அட்டை பிறப்பு ஆண்டு பிறந்த தேதியுடன் பொருந்துகிறது.',
    },
  };
}

export function validateForeignTaxJurisdiction(ctx: ValidationContext): ValidatorOutcome {
  const outside = strVal(ctx, 'tax_residency_outside_sl').toLowerCase();
  if (!outside) {
    return {
      status: 'not_applicable',
      fieldKeys: ['tax_residency_outside_sl'],
      technicalReasonCode: 'FOREIGN_TAX_NOT_ANSWERED',
      message: {
        en: 'Foreign tax jurisdiction follow-up applies when foreign tax residency is Yes.',
        si: 'විදේශ බදු පදිංචිය “ඔව්” නම් පමණක් මෙය අදාළ වේ.',
        ta: 'வெளிநாட்டு வரி வசிப்பிடம் “ஆம்” எனில் மட்டுமே பொருந்தும்.',
      },
    };
  }
  if (outside === 'yes' && !strVal(ctx, 'foreign_tax_jurisdiction')) {
    return {
      status: 'failed',
      rootCauseKey: 'missing:foreign_tax_jurisdiction',
      fieldKeys: ['foreign_tax_jurisdiction'],
      technicalReasonCode: 'FOREIGN_TAX_JURISDICTION_REQUIRED',
      message: {
        en: 'Specify at least one foreign tax jurisdiction.',
        si: 'අවම වශයෙන් එක් විදේශ බදු රටක් සඳහන් කරන්න.',
        ta: 'குறைந்தது ஒரு வெளிநாட்டு வரி நாட்டைக் குறிப்பிடவும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['tax_residency_outside_sl', 'foreign_tax_jurisdiction'],
    technicalReasonCode: 'FOREIGN_TAX_FOLLOWUP_OK',
    message: {
      en: 'Foreign tax residency follow-up complete.',
      si: 'විදේශ බදු තොරතුරු සම්පූර්ණයි.',
      ta: 'வெளிநாட்டு வரித் தகவல் நிறைவடைந்தது.',
    },
  };
}

export function validatePepDetailsCross(ctx: ValidationContext): ValidatorOutcome {
  const pep = strVal(ctx, 'pep_declaration').toLowerCase();
  if (!pep || pep === 'no') {
    return {
      status: pep === 'no' ? 'passed' : 'not_applicable',
      fieldKeys: ['pep_declaration'],
      technicalReasonCode: pep === 'no' ? 'PEP_DECLARED_NO' : 'PEP_UNANSWERED',
      message: {
        en: pep === 'no' ? 'No enhanced PEP review triggered.' : 'Waiting for explicit PEP declaration.',
        si: pep === 'no' ? 'අමතර PEP සමාලෝචනයක් අවශ්‍ය නැත.' : 'PEP ප්‍රකාශනය අපේක්ෂිතයි.',
        ta: pep === 'no' ? 'கூடுதல் PEP மதிப்பாய்வு தேவையில்லை.' : 'PEP அறிவிப்பு எதிர்பார்க்கப்படுகிறது.',
      },
    };
  }

  const details = strVal(ctx, 'pep_details');
  if (!details) {
    return {
      status: 'requires_review',
      rootCauseKey: 'staff_review:pep_details',
      fieldKeys: ['pep_declaration', 'pep_details'],
      technicalReasonCode: 'PEP_YES_DETAILS_AND_REVIEW_REQUIRED',
      message: {
        en: 'PEP declared as Yes: please provide supporting details. Compliance staff review is required.',
        si: 'PEP “ඔව්” ලෙස ප්‍රකාශ කර ඇත: විස්තර සපයන්න. කාර්ය මණ්ඩල සමාලෝචනය අවශ්‍යයි.',
        ta: 'PEP “ஆம்” என அறிவிக்கப்பட்டுள்ளது: விவரங்களை வழங்கவும். பணியாளர் மதிப்பாய்வு அவசியம்.',
      },
    };
  }

  return {
    status: 'requires_review',
    rootCauseKey: 'staff_review:pep_declared',
    fieldKeys: ['pep_declaration', 'pep_details'],
    technicalReasonCode: 'PEP_YES_COMPLIANCE_REVIEW',
    message: {
      en: 'Positive PEP declaration requires manual Senfin compliance review before approval.',
      si: 'PEP ප්‍රකාශනය අනුමැතියට පෙර අනුකූලතා කාර්ය මණ්ඩල සමාලෝචනයට යොමු කෙරේ.',
      ta: 'PEP அறிவிப்பு ஒப்புதலுக்கு முன் இணக்கப் பணியாளர் மதிப்பாய்வு தேவை.',
    },
  };
}
