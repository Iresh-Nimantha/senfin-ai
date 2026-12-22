import type { ValidatorOutcome } from './field-validator';
import type { ValidationContext } from './types';

const PROHIBITED_AUTO_ORIGINS = new Set([
  'document_extracted',
  'ocr_candidate',
  'vision_candidate',
  'structured_ai_candidate',
  'derived_deterministic',
]);

export function validateExplicitComplianceAnswer(
  ctx: ValidationContext,
  targetFieldKeys: string[],
): ValidatorOutcome {
  const fieldKey = targetFieldKeys[0] ?? 'pep_declaration';
  const field = ctx.fields[fieldKey];
  const val = typeof field?.value === 'string' ? field.value.trim().toLowerCase() : '';
  if (val !== 'yes' && val !== 'no') {
    return {
      status: 'failed',
      rootCauseKey: `missing:${fieldKey}`,
      fieldKeys: [fieldKey],
      technicalReasonCode: 'COMPLIANCE_EXPLICIT_ANSWER_REQUIRED',
      message: {
        en: 'Please answer Yes or No explicitly. Compliance questions are never pre-selected.',
        si: 'කරුණාකර ඔව් හෝ නැත පැහැදිලිව තෝරන්න.',
        ta: 'தயவுசெய்து ஆம் அல்லது இல்லை என்பதை வெளிப்படையாகத் தேர்ந்தெடுக்கவும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: [fieldKey],
    technicalReasonCode: 'COMPLIANCE_EXPLICIT_ANSWER_PRESENT',
    message: {
      en: 'Explicit compliance answer recorded.',
      si: 'අනුකූලතා පිළිතුර සටහන් කර ඇත.',
      ta: 'இணக்கப் பதில் பதிவு செய்யப்பட்டுள்ளது.',
    },
  };
}

export function validateComplianceNoDefaultPolicy(ctx: ValidationContext): ValidatorOutcome {
  const violations: string[] = [];
  for (const key of ['pep_declaration', 'fatca_declaration', 'crs_declaration']) {
    const f = ctx.fields[key];
    if (!f || f.value === null || f.value === undefined || f.value === '') continue;
    if (PROHIBITED_AUTO_ORIGINS.has(f.origin)) {
      violations.push(key);
    }
  }
  if (violations.length > 0) {
    return {
      status: 'failed',
      rootCauseKey: `compliance_auto_default:${violations.sort().join(',')}`,
      fieldKeys: violations,
      technicalReasonCode: 'COMPLIANCE_DEFAULT_PROHIBITED',
      message: {
        en: `Compliance declarations (${violations.join(', ')}) cannot be pre-filled from OCR, AI, or defaults.`,
        si: 'අනුකූලතා ප්‍රකාශන ස්වයංක්‍රීයව පිරවිය නොහැක.',
        ta: 'இணக்க அறிவிப்புகளை தானாக நிரப்ப முடியாது.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['pep_declaration', 'fatca_declaration', 'crs_declaration'],
    technicalReasonCode: 'COMPLIANCE_NO_AUTO_DEFAULTS_OK',
    message: {
      en: 'No prohibited auto-filled compliance values detected.',
      si: 'ස්වයංක්‍රීයව පිරවූ අනුකූලතා අගයන් නොමැත.',
      ta: 'தானாக நிரப்பப்பட்ட இணக்க மதிப்புகள் எதுவும் இல்லை.',
    },
  };
}

export function validateComplianceLegalTextStatus(): ValidatorOutcome {
  return {
    status: 'pending',
    rootCauseKey: 'pending_legal:compliance_wording',
    technicalReasonCode: 'COMPLIANCE_LEGAL_SIGNOFF_PENDING',
    message: {
      en: 'Final regulatory wording for PEP, FATCA, and CRS declarations awaits formal legal sign-off.',
      si: 'PEP, FATCA සහ CRS ප්‍රකාශනවල අවසන් නීතිමය වචන අනුමැතිය අපේක්ෂිතයි.',
      ta: 'PEP, FATCA மற்றும் CRS அறிவிப்புகளின் இறுதி சட்ட வாசகங்கள் ஒப்புதலுக்குக் காத்திருக்கின்றன.',
    },
  };
}
