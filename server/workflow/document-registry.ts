import { WORKFLOW_RULES_VERSION, type WorkflowDocumentDefinition } from './types';

const TEN_MB = 10 * 1024 * 1024;
const FIVE_MB = 5 * 1024 * 1024;

/**
 * Version-controlled document requirements registry.
 * Conditional items (address proof, selfie, TIN evidence, broker requested) are resolved
 * deterministically from approved conditions rather than blindly marked mandatory for everyone.
 */
export const WORKFLOW_DOCUMENT_REGISTRY: readonly WorkflowDocumentDefinition[] = [
  {
    documentType: 'nic_front',
    category: 'identity',
    displayName: {
      en: 'NIC (front) or Passport bio page',
      si: 'ජාතික හැඳුනුම්පත (ඉදිරිපස) හෝ ගමන් බලපත්‍රය',
      ta: 'தேசிய அடையாள அட்டை (முன்பக்கம்) அல்லது கடவுச்சீட்டு',
    },
    description: {
      en: 'Clear, uncropped copy showing full legal name, photo, and ID number.',
      si: 'සම්පූර්ණ නම, ඡායාරූපය සහ හැඳුනුම්පත් අංකය පැහැදිලිව පෙනෙන පිටපතක්.',
      ta: 'முழு பெயர், புகைப்படம் மற்றும் அடையாள எண் தெளிவாகத் தெரியும் நகல்.',
    },
    acceptedFormats: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeBytes: TEN_MB,
    applicabilityCondition: { op: 'always' },
    requiredCondition: { op: 'always' },
    supportedFields: ['full_legal_name'],
    replacementPolicy: 'replace_with_new_revision',
    qualityRequirements: ['no_glare', 'all_corners_visible', 'readable_text'],
    approvalRequirement: 'approved',
    schemaCompatibility: 'existing',
    rulesVersion: WORKFLOW_RULES_VERSION,
  },
  {
    documentType: 'nic_back',
    category: 'identity',
    displayName: {
      en: 'NIC (back)',
      si: 'ජාතික හැඳුනුම්පත (පිටුපස)',
      ta: 'தேசிய அடையாள அட்டை (பின்பக்கம்)',
    },
    description: {
      en: 'Back side of Sri Lankan National Identity Card showing address details.',
      si: 'ලිපින විස්තර පෙනෙන ජාතික හැඳුනුම්පතේ පිටුපස පිටපත.',
      ta: 'முகவரி விவரங்கள் தெரியும் தேசிய அடையாள அட்டையின் பின்பக்கம்.',
    },
    acceptedFormats: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeBytes: TEN_MB,
    applicabilityCondition: {
      op: 'not',
      expr: { op: 'answer_equals', fieldKey: 'identity_document_kind', value: 'passport' },
    },
    requiredCondition: { op: 'always' },
    supportedFields: ['residential_address_line1'],
    replacementPolicy: 'replace_with_new_revision',
    qualityRequirements: ['no_glare', 'all_corners_visible', 'readable_address'],
    approvalRequirement: 'approved',
    schemaCompatibility: 'existing',
    rulesVersion: WORKFLOW_RULES_VERSION,
  },
  {
    documentType: 'bank_proof',
    category: 'banking',
    displayName: {
      en: 'Bank account confirmation',
      si: 'බැංකු ගිණුම් තහවුරු කිරීම',
      ta: 'வங்கி கணக்கு உறுதிப்படுத்தல்',
    },
    description: {
      en: 'Recent bank statement header or passbook page confirming settlement/dividend account details.',
      si: 'ලාභාංශ සහ ගෙවීම් ගිණුම් විස්තර තහවුරු කරන බැංකු ප්‍රකාශයක් හෝ පොත් පිටුවක්.',
      ta: 'பங்கீடு மற்றும் தீர்வு கணக்கு விவரங்களை உறுதிப்படுத்தும் வங்கி அறிக்கை அல்லது பாஸ்புக் பக்கம்.',
    },
    acceptedFormats: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeBytes: TEN_MB,
    applicabilityCondition: { op: 'always' },
    requiredCondition: {
      op: 'any',
      exprs: [
        { op: 'always' },
        { op: 'document_quality_issue', documentType: 'bank_proof' },
      ],
    },
    supportedFields: ['dividend_bank_account'],
    replacementPolicy: 'replace_with_new_revision',
    qualityRequirements: ['account_holder_visible', 'account_number_readable', 'bank_name_visible'],
    approvalRequirement: 'approved',
    schemaCompatibility: 'existing',
    rulesVersion: WORKFLOW_RULES_VERSION,
  },
  {
    documentType: 'address_proof',
    category: 'address',
    displayName: {
      en: 'Proof of residential address',
      si: 'පදිංචි ලිපින සනාථ කිරීම',
      ta: 'வசிப்பிட முகவரி சான்று',
    },
    description: {
      en: 'Recent utility bill, bank statement, or GN certificate when address differs from NIC or additional proof is required.',
      si: 'ලිපිනය NIC වලින් වෙනස් නම් හෝ අමතර සාක්ෂි අවශ්‍ය නම් මෑතකදී ලැබුණු උපයෝගීතා බිල්පතක් හෝ බැංකු ප්‍රකාශයක්.',
      ta: 'முகவரி NIC இலிருந்து வேறுபட்டால் அல்லது கூடுதல் ஆதாரம் தேவைப்பட்டால் சமீபத்திய பயன்பாட்டு பில் அல்லது வங்கி அறிக்கை.',
    },
    acceptedFormats: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeBytes: TEN_MB,
    applicabilityCondition: { op: 'always' },
    requiredCondition: {
      op: 'any',
      exprs: [
        { op: 'answer_equals', fieldKey: 'address_differs_from_nic', value: true },
        { op: 'has_broker_request', documentType: 'address_proof' },
        { op: 'document_quality_issue', documentType: 'nic_back' },
      ],
    },
    supportedFields: ['residential_address_line1'],
    replacementPolicy: 'append_supporting',
    qualityRequirements: ['recent_date_visible', 'applicant_name_visible', 'readable_address'],
    approvalRequirement: 'approved',
    schemaCompatibility: 'existing',
    rulesVersion: WORKFLOW_RULES_VERSION,
  },
  {
    documentType: 'selfie',
    category: 'verification',
    displayName: {
      en: 'Live selfie verification photo',
      si: 'සජීවී සෙල්ෆි සත්‍යාපන ඡායාරූපය',
      ta: 'நேரடி செல்ஃபி சரிபார்ப்பு புகைப்படம்',
    },
    description: {
      en: 'Optional unless required by approved compliance policy or requested by an authorized reviewer.',
      si: 'අනුමත අනුකූලතා ප්‍රතිපත්තියක් හෝ බලයලත් සමාලෝචකයෙකු ඉල්ලා සිටින්නේ නම් පමණක් අවශ්‍ය වේ.',
      ta: 'அங்கீகரிக்கப்பட்ட இணக்கக் கொள்கை அல்லது மதிப்பாய்வாளர் கோரினால் மட்டுமே தேவைப்படும்.',
    },
    acceptedFormats: ['image/jpeg', 'image/png'],
    maxFileSizeBytes: FIVE_MB,
    applicabilityCondition: {
      op: 'any',
      exprs: [
        { op: 'has_broker_request', documentType: 'selfie' },
        { op: 'pending_rule_approval', ruleRef: 'doc:selfie_policy' },
      ],
    },
    requiredCondition: {
      op: 'any',
      exprs: [
        { op: 'has_broker_request', documentType: 'selfie' },
        { op: 'pending_rule_approval', ruleRef: 'doc:selfie_policy' },
      ],
    },
    supportedFields: [],
    replacementPolicy: 'replace_with_new_revision',
    qualityRequirements: ['face_centered', 'good_lighting', 'no_obstructions'],
    approvalRequirement: 'conditional_pending_approval',
    schemaCompatibility: 'existing',
    rulesVersion: WORKFLOW_RULES_VERSION,
  },
  {
    documentType: 'tin_evidence',
    category: 'tax',
    displayName: {
      en: 'TIN confirmation document',
      si: 'TIN තහවුරු කිරීමේ ලේඛනය',
      ta: 'TIN உறுதிப்படுத்தல் ஆவணம்',
    },
    description: {
      en: 'Pending approved tax policy and database document classification confirmation. Not mandatory for every applicant by default.',
      si: 'අනුමත බදු ප්‍රතිපත්තිය සහ දත්ත ගබඩා වර්ගීකරණ තහවුරු කිරීම අපේක්ෂිතයි. සෑම අයදුම්කරුවෙකුටම අනිවාර්ය නොවේ.',
      ta: 'அங்கீகரிக்கப்பட்ட வரிக் கொள்கை மற்றும் தரவுத்தள வகைப்பாடு உறுதிப்படுத்தலுக்கு நிலுவையில் உள்ளது. அனைவருக்கும் கட்டாயம் இல்லை.',
    },
    acceptedFormats: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeBytes: TEN_MB,
    applicabilityCondition: {
      op: 'any',
      exprs: [
        { op: 'has_broker_request', documentType: 'tin_evidence' },
        { op: 'pending_rule_approval', ruleRef: 'doc:tin_evidence_policy' },
      ],
    },
    requiredCondition: {
      op: 'any',
      exprs: [
        { op: 'has_broker_request', documentType: 'tin_evidence' },
        { op: 'pending_rule_approval', ruleRef: 'doc:tin_evidence_policy' },
      ],
    },
    supportedFields: ['tin_number'],
    replacementPolicy: 'append_supporting',
    qualityRequirements: ['tin_number_visible', 'issuing_authority_visible'],
    approvalRequirement: 'conditional_pending_approval',
    schemaCompatibility: 'requires_schema_verification',
    rulesVersion: WORKFLOW_RULES_VERSION,
  },
  {
    documentType: 'broker_requested',
    category: 'broker',
    displayName: {
      en: 'Additional broker-requested evidence',
      si: 'තැරැව්කරු ඉල්ලා සිටි අමතර ලේඛනය',
      ta: 'தரகர் கோரிய கூடுதல் ஆவணம்',
    },
    description: {
      en: 'Required only when an authorized Senfin staff member posts a formal correction/document request.',
      si: 'බලයලත් Senfin කාර්ය මණ්ඩල සාමාජිකයෙකු නිල ඉල්ලීමක් කළහොත් පමණක් අවශ්‍ය වේ.',
      ta: 'அங்கீகரிக்கப்பட்ட Senfin பணியாளர் அதிகாரப்பூர்வ திருத்தக் கோரிக்கையை அனுப்பினால் மட்டுமே தேவைப்படும்.',
    },
    acceptedFormats: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeBytes: TEN_MB,
    applicabilityCondition: { op: 'has_broker_request', documentType: 'broker_requested' },
    requiredCondition: { op: 'has_broker_request', documentType: 'broker_requested' },
    supportedFields: [],
    replacementPolicy: 'append_supporting',
    qualityRequirements: ['clear_legible_copy'],
    approvalRequirement: 'approved',
    schemaCompatibility: 'existing',
    rulesVersion: WORKFLOW_RULES_VERSION,
  },
];

export function getDocumentDefinition(docType: string): WorkflowDocumentDefinition | undefined {
  return WORKFLOW_DOCUMENT_REGISTRY.find((d) => d.documentType === docType);
}
