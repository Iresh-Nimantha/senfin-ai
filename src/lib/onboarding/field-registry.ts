export type FieldCategory =
  | 'personal'
  | 'contact'
  | 'residential_address'
  | 'correspondence_address'
  | 'bank'
  | 'employment'
  | 'financial'
  | 'tax_tin'
  | 'compliance'
  | 'broker_adviser'
  | 'consent';

export type FieldRequirementStatus =
  | 'required_official'
  | 'conditional_official'
  | 'optional'
  | 'pending_confirmation';

export type FieldSensitivity =
  | 'public'
  | 'internal'
  | 'pii'
  | 'restricted_financial'
  | 'restricted_identity';

export interface RegistrationFieldDefinition {
  fieldKey: string;
  category: FieldCategory;
  labels: {
    en: string;
    si: string;
    ta: string;
  };
  dataType: 'text' | 'date' | 'email' | 'phone' | 'select' | 'boolean' | 'currency' | 'identifier';
  requirementStatus: FieldRequirementStatus;
  approvedEvidenceSources: string[];
  validationRule: string;
  defaultSuggestionRule: string | null;
  editable: boolean;
  requiresExplicitConfirmation: boolean;
  allowAutoConfirm: false;
  sensitivity: FieldSensitivity;
  ruleVersion: string;
}

/**
 * Initial configurable field registry baseline for Phase 02.
 * Distinguishes official confirmed requirements from pending items.
 * Compliance declarations and consent NEVER allow auto-confirmation.
 */
export const REGISTRATION_FIELD_REGISTRY: readonly RegistrationFieldDefinition[] = [
  {
    fieldKey: 'full_legal_name',
    category: 'personal',
    labels: {
      en: 'Full legal name (as per NIC/Passport)',
      si: 'සම්පූර්ණ නීත්‍යානුකූල නම (NIC/ගමන් බලපත්‍රය අනුව)',
      ta: 'முழு சட்டபூர்வ பெயர் (NIC/கடவுச்சீட்டின் படி)',
    },
    dataType: 'text',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['nic_front', 'passport_bio'],
    validationRule: 'min:2,max:160',
    defaultSuggestionRule: 'never_overwrite_confirmed',
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'restricted_identity',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'verified_phone_number',
    category: 'contact',
    labels: {
      en: 'Verified mobile number',
      si: 'තහවුරු කළ ජංගම දුරකථන අංකය',
      ta: 'சரிபார்க்கப்பட்ட கைபேசி எண்',
    },
    dataType: 'phone',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['supabase_phone_otp'],
    validationRule: 'e164_phone',
    defaultSuggestionRule: null,
    editable: false,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'pii',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'residential_address_line1',
    category: 'residential_address',
    labels: {
      en: 'Residential address',
      si: 'පදිංචි ලිපිනය',
      ta: 'வசிப்பிட முகவரி',
    },
    dataType: 'text',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['nic_back', 'proof_of_address'],
    validationRule: 'min:5,max:240',
    defaultSuggestionRule: 'suggest_from_matched_extraction',
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'pii',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'correspondence_same_as_residential',
    category: 'correspondence_address',
    labels: {
      en: 'Correspondence address matches residential',
      si: 'ලිපි හුවමාරු ලිපිනය පදිංචි ලිපිනයට සමානද',
      ta: 'தொடர்பு முகவரி வசிப்பிட முகவரியா',
    },
    dataType: 'boolean',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['manual_entry'],
    validationRule: 'boolean',
    defaultSuggestionRule: null,
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'internal',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'dividend_bank_account',
    category: 'bank',
    labels: {
      en: 'Settlement / dividend bank account',
      si: 'ගෙවීම් / ලාභාංශ බැංකු ගිණුම',
      ta: 'பங்கீட்டு வங்கி கணக்கு',
    },
    dataType: 'identifier',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['bank_confirmation'],
    validationRule: 'bank_account_digits',
    defaultSuggestionRule: null,
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'restricted_financial',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'employment_status',
    category: 'employment',
    labels: {
      en: 'Employment status',
      si: 'රැකියා තත්ත්වය',
      ta: 'வேலைவாய்ப்பு நிலை',
    },
    dataType: 'select',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['manual_entry'],
    validationRule: 'enum:employed,self_employed,student,retired,other',
    defaultSuggestionRule: null,
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'pii',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'source_of_funds',
    category: 'financial',
    labels: {
      en: 'Primary source of funds',
      si: 'මූලික මුදල් මූලාශ්‍රය',
      ta: 'முதன்மை நிதி ஆதாரம்',
    },
    dataType: 'select',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['manual_entry'],
    validationRule: 'required_selection',
    defaultSuggestionRule: null,
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'restricted_financial',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'tin_number',
    category: 'tax_tin',
    labels: {
      en: 'Tax Identification Number (TIN)',
      si: 'බදු හඳුනාගැනීමේ අංකය (TIN)',
      ta: 'வரி அடையாள எண் (TIN)',
    },
    dataType: 'identifier',
    requirementStatus: 'pending_confirmation',
    approvedEvidenceSources: ['tin_evidence'],
    validationRule: 'pending_official_confirmation',
    defaultSuggestionRule: null,
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'restricted_identity',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'pep_declaration',
    category: 'compliance',
    labels: {
      en: 'Politically Exposed Person (PEP) declaration',
      si: 'දේශපාලනිකව නිරාවරණය වූ පුද්ගල (PEP) ප්‍රකාශය',
      ta: 'அரசியல் ரீதியாக வெளிப்படுத்தப்பட்ட நபர் (PEP) அறிவிப்பு',
    },
    dataType: 'boolean',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['manual_entry'],
    validationRule: 'explicit_user_choice_only',
    defaultSuggestionRule: null,
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'restricted_identity',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'preferred_broker_branch',
    category: 'broker_adviser',
    labels: {
      en: 'Preferred broker branch',
      si: 'කැමති තැරැව්කාර ශාඛාව',
      ta: 'விருப்பமான தரகு கிளை',
    },
    dataType: 'select',
    requirementStatus: 'conditional_official',
    approvedEvidenceSources: ['broker_branches'],
    validationRule: 'uuid_ref',
    defaultSuggestionRule: null,
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'internal',
    ruleVersion: '2026.1',
  },
  {
    fieldKey: 'cds_terms_consent',
    category: 'consent',
    labels: {
      en: 'CDS registration terms & data privacy consent',
      si: 'CDS ලියාපදිංචි නියමයන් සහ දත්ත රහස්‍යතා කැමැත්ත',
      ta: 'CDS பதிவு விதிமுறைகள் மற்றும் தரவு தனியுரிமை சம்மதம்',
    },
    dataType: 'boolean',
    requirementStatus: 'required_official',
    approvedEvidenceSources: ['manual_entry'],
    validationRule: 'must_be_true_explicit',
    defaultSuggestionRule: null,
    editable: true,
    requiresExplicitConfirmation: true,
    allowAutoConfirm: false,
    sensitivity: 'pii',
    ruleVersion: '2026.1',
  },
];
