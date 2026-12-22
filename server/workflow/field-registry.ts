import { REGISTRATION_FIELD_REGISTRY, type FieldCategory } from '../../src/lib/onboarding/field-registry';
import {
  WORKFLOW_RULES_VERSION,
  type FieldProvenanceSource,
  type LocalizedText,
  type WorkflowFieldDefinition,
} from './types';

export const CATEGORY_LABELS: Record<FieldCategory, LocalizedText> = {
  personal: {
    en: 'Personal identity',
    si: 'පුද්ගලික අනන්‍යතාවය',
    ta: 'தனிப்பட்ட அடையாளம்',
  },
  contact: {
    en: 'Contact information',
    si: 'සම්බන්ධතා තොරතුරු',
    ta: 'தொடர்பு விவரங்கள்',
  },
  residential_address: {
    en: 'Residential information',
    si: 'පදිංචි තොරතුරු',
    ta: 'வசிப்பிட விவரங்கள்',
  },
  correspondence_address: {
    en: 'Correspondence address',
    si: 'ලිපි හුවමාරු ලිපිනය',
    ta: 'தொடர்பு முகவரி',
  },
  bank: {
    en: 'Banking information',
    si: 'බැංකු තොරතුරු',
    ta: 'வங்கி விவரங்கள்',
  },
  employment: {
    en: 'Employment information',
    si: 'රැකියා තොරතුරු',
    ta: 'வேலைவாய்ப்பு விவரங்கள்',
  },
  financial: {
    en: 'Financial information',
    si: 'මූල්‍ය තොරතුරු',
    ta: 'நிதி விவரங்கள்',
  },
  tax_tin: {
    en: 'Tax information',
    si: 'බදු තොරතුරු',
    ta: 'வரி விவரங்கள்',
  },
  compliance: {
    en: 'Compliance declarations',
    si: 'අනුකූලතා ප්‍රකාශන',
    ta: 'இணக்க அறிவிப்புகள்',
  },
  broker_adviser: {
    en: 'Broker & adviser selection',
    si: 'තැරැව්කරු සහ උපදේශක තේරීම',
    ta: 'தரகர் மற்றும் ஆலோசகர் தேர்வு',
  },
  consent: {
    en: 'Consent & declarations',
    si: 'කැමැත්ත සහ ප්‍රකාශන',
    ta: 'சம்மதம் மற்றும் அறிவிப்புகள்',
  },
};

function mapEvidenceSource(raw: string): FieldProvenanceSource {
  switch (raw) {
    case 'nic_front':
      return 'nic_front';
    case 'nic_back':
      return 'nic_back';
    case 'passport_bio':
      return 'passport_bio';
    case 'bank_confirmation':
    case 'bank_statement':
      return 'bank_proof';
    case 'proof_of_address':
    case 'address_proof':
      return 'address_proof';
    case 'tin_evidence':
      return 'tin_evidence';
    case 'supabase_phone_otp':
      return 'verified_mobile';
    default:
      return 'applicant_entered';
  }
}

const NEVER_INVENT_FIELDS = new Set<string>([
  'dividend_bank_account',
  'employment_status',
  'source_of_funds',
  'tin_number',
  'pep_declaration',
  'cds_terms_consent',
]);

/**
 * Version-controlled workflow field registry extending the Phase 02 shared baseline
 * in `src/lib/onboarding/field-registry.ts` without duplicating label dictionaries.
 * Unconfirmed business rules stay explicitly marked `pending_rule_approval` and are
 * NOT enforced as mandatory production blockers until approved.
 */
export const WORKFLOW_FIELD_REGISTRY: readonly WorkflowFieldDefinition[] =
  REGISTRATION_FIELD_REGISTRY.map((base, idx): WorkflowFieldDefinition => {
    const isPending = base.requirementStatus === 'pending_confirmation';
    const isConditionalBroker = base.fieldKey === 'preferred_broker_branch';

    const applicabilityCondition: WorkflowFieldDefinition['applicabilityCondition'] = isPending
      ? { op: 'pending_rule_approval', ruleRef: `field:${base.fieldKey}` }
      : { op: 'always' };

    const requiredCondition: WorkflowFieldDefinition['requiredCondition'] = isPending
      ? { op: 'pending_rule_approval', ruleRef: `field:${base.fieldKey}` }
      : isConditionalBroker
        ? { op: 'pending_rule_approval', ruleRef: 'broker_branch_selection_policy' }
        : { op: 'always' };

    return {
      fieldKey: base.fieldKey,
      categoryKey: base.category,
      labels: { ...base.labels },
      description: {
        en: base.labels.en,
        si: base.labels.si,
        ta: base.labels.ta,
      },
      dataType: base.dataType,
      baseRequirementStatus: base.requirementStatus,
      applicabilityCondition,
      requiredCondition,
      acceptedEvidenceSources: base.approvedEvidenceSources.map(mapEvidenceSource),
      extractionEligible: base.approvedEvidenceSources.some((src) =>
        ['nic_front', 'nic_back', 'passport_bio', 'bank_confirmation', 'proof_of_address'].includes(src),
      ),
      derivationEligible: base.fieldKey === 'full_legal_name' || base.fieldKey === 'residential_address_line1',
      editable: base.editable,
      requiresExplicitConfirmation: base.requiresExplicitConfirmation,
      allowAutoConfirm: false,
      neverInventDefault: NEVER_INVENT_FIELDS.has(base.fieldKey),
      validationRuleRefs: [base.validationRule],
      sensitivity: base.sensitivity,
      displayOrder: (idx + 1) * 10,
      rulesVersion: WORKFLOW_RULES_VERSION,
    };
  });

export function getWorkflowFieldByKey(fieldKey: string): WorkflowFieldDefinition | undefined {
  return WORKFLOW_FIELD_REGISTRY.find((f) => f.fieldKey === fieldKey);
}

/**
 * Safe intelligent defaults policy guard: explicitly prevents inventing financial,
 * employment, tax, compliance, consent, or bank account numbers.
 */
export function canSuggestDerivedDefault(fieldKey: string): boolean {
  const def = getWorkflowFieldByKey(fieldKey);
  if (!def) {
    return false;
  }
  return def.derivationEligible && !def.neverInventDefault;
}

export function getOrderedFieldCategories(): FieldCategory[] {
  const seen = new Set<FieldCategory>();
  const list: FieldCategory[] = [];
  for (const field of WORKFLOW_FIELD_REGISTRY) {
    if (!seen.has(field.categoryKey)) {
      seen.add(field.categoryKey);
      list.push(field.categoryKey);
    }
  }
  return list;
}
