import {
  SMART_DEFAULTS_RULE_VERSION,
  type SmartDefaultSuggestion,
} from './types';
import { parseSriLankanName } from './name-parser';
import { deriveFromSriLankanNic } from './nic-derivation-service';
import { getPlainOriginLabel } from './field-provenance-service';
import { safeMaskForField } from './conflict-detector';

/**
 * Explicitly prohibited automatic default fields (compliance, financial, legal & consent).
 * These MUST NEVER be auto-suggested, guessed, or pre-checked under any circumstance.
 */
export const PROHIBITED_SMART_DEFAULT_FIELDS: ReadonlySet<string> = new Set([
  'employment_status',
  'occupation',
  'employer_name',
  'monthly_income',
  'annual_income',
  'source_of_funds',
  'source_of_wealth',
  'investment_objectives',
  'investment_experience',
  'risk_tolerance',
  'pep_declaration',
  'fatca_declaration',
  'crs_declaration',
  'tax_residency',
  'beneficial_ownership',
  'cds_terms_consent',
  'legal_agreement_acceptance',
  'privacy_consent',
  'tin_number',
]);

export function isSmartDefaultProhibited(fieldKey: string): boolean {
  return PROHIBITED_SMART_DEFAULT_FIELDS.has(fieldKey);
}

/**
 * Generates SAFE, non-authoritative, confirmation-required smart defaults only.
 * NEVER auto-confirms, NEVER overwrites confirmed fields, and NEVER guesses compliance answers.
 */
export function generateSafeSmartDefaults(params: {
  legalNameFromDocument?: string | null;
  nicNumber?: string | null;
  visibleDob?: string | null;
  verifiedPhone?: string | null;
  authenticatedEmail?: string | null;
  residentialAddress?: string | null;
  correspondenceSameAsResidential?: boolean | null;
  confirmedFieldKeys: ReadonlySet<string>;
}): SmartDefaultSuggestion[] {
  const suggestions: SmartDefaultSuggestion[] = [];

  const pushIfSafe = (item: SmartDefaultSuggestion) => {
    if (isSmartDefaultProhibited(item.fieldKey)) return;
    if (params.confirmedFieldKeys.has(item.fieldKey)) return;
    if (!item.suggestedValue.trim()) return;
    suggestions.push(item);
  };

  // 1. Verified email from authenticated account
  if (params.authenticatedEmail) {
    pushIfSafe({
      fieldKey: 'email_address',
      categoryKey: 'contact',
      label: {
        en: 'Email address',
        si: 'විද්‍යුත් තැපැල් ලිපිනය',
        ta: 'மின்னஞ்சல் முகவரி',
      },
      suggestedValue: params.authenticatedEmail.trim(),
      maskedValue: params.authenticatedEmail.trim(),
      origin: 'authenticated_account',
      originLabel: getPlainOriginLabel('authenticated_account'),
      reason: 'Retrieved from your authenticated account email.',
      ruleVersion: SMART_DEFAULTS_RULE_VERSION,
      requiresApplicantConfirmation: true,
      autoConfirmed: false,
      evidenceSummary: 'Authenticated Google / Supabase email',
      dependsOnFieldKeys: [],
      isUncertain: false,
    });
  }

  // 2. Verified mobile number from OTP verification
  if (params.verifiedPhone) {
    pushIfSafe({
      fieldKey: 'verified_phone_number',
      categoryKey: 'contact',
      label: {
        en: 'Verified mobile number',
        si: 'තහවුරු කළ ජංගම දුරකථන අංකය',
        ta: 'சரிபார்க்கப்பட்ட கைபேசி எண்',
      },
      suggestedValue: params.verifiedPhone.trim(),
      maskedValue: safeMaskForField('verified_phone_number', params.verifiedPhone),
      origin: 'verified_contact',
      originLabel: getPlainOriginLabel('verified_contact'),
      reason: 'Retrieved from your OTP-verified mobile number.',
      ruleVersion: SMART_DEFAULTS_RULE_VERSION,
      requiresApplicantConfirmation: true,
      autoConfirmed: false,
      evidenceSummary: 'Supabase Phone OTP verification',
      dependsOnFieldKeys: [],
      isUncertain: false,
    });
  }

  // 3. Name with initials & surname suggestions derived strictly from legal document name (NOT Google profile name)
  if (params.legalNameFromDocument) {
    const parsed = parseSriLankanName(params.legalNameFromDocument);
    if (parsed.suggestedNameWithInitials) {
      pushIfSafe({
        fieldKey: 'name_with_initials',
        categoryKey: 'personal',
        label: {
          en: 'Name with initials',
          si: 'මුලකුරු සමඟ නම',
          ta: 'முதலெழுத்துக்களுடன் பெயர்',
        },
        suggestedValue: parsed.suggestedNameWithInitials,
        maskedValue: parsed.suggestedNameWithInitials,
        origin: 'deterministic_derivation',
        originLabel: getPlainOriginLabel('deterministic_derivation', null, 'name_with_initials'),
        reason: parsed.isUncertain
          ? 'Generated suggestion from document name; please double-check boundaries and spelling.'
          : 'Suggested from your identity document legal name.',
        ruleVersion: parsed.ruleVersion,
        requiresApplicantConfirmation: true,
        autoConfirmed: false,
        evidenceSummary: 'Derived from document legal name',
        dependsOnFieldKeys: ['full_legal_name'],
        isUncertain: parsed.isUncertain,
      });
    }
    if (parsed.suggestedSurname) {
      pushIfSafe({
        fieldKey: 'surname',
        categoryKey: 'personal',
        label: {
          en: 'Surname',
          si: 'වාසගම',
          ta: 'குடும்பப் பெயர்',
        },
        suggestedValue: parsed.suggestedSurname,
        maskedValue: parsed.suggestedSurname,
        origin: 'deterministic_derivation',
        originLabel: getPlainOriginLabel('deterministic_derivation', null, 'surname'),
        reason: parsed.isUncertain
          ? 'Suggested surname from document name; please verify for multi-word or regional naming conventions.'
          : 'Suggested from your identity document legal name.',
        ruleVersion: parsed.ruleVersion,
        requiresApplicantConfirmation: true,
        autoConfirmed: false,
        evidenceSummary: 'Derived from document legal name',
        dependsOnFieldKeys: ['full_legal_name'],
        isUncertain: parsed.isUncertain,
      });
    }
  }

  // 4. Date of birth derived from NIC ONLY when visible DOB is absent
  if (params.nicNumber && !params.visibleDob) {
    const derived = deriveFromSriLankanNic({
      nicValue: params.nicNumber,
      visibleDob: null,
    });
    if (derived.derivedDateOfBirth) {
      pushIfSafe({
        fieldKey: 'date_of_birth',
        categoryKey: 'personal',
        label: {
          en: 'Date of birth',
          si: 'උපන් දිනය',
          ta: 'பிறந்த தேதி',
        },
        suggestedValue: derived.derivedDateOfBirth,
        maskedValue: safeMaskForField('date_of_birth', derived.derivedDateOfBirth),
        origin: 'deterministic_derivation',
        originLabel: getPlainOriginLabel('deterministic_derivation', null, 'date_of_birth'),
        reason: 'Derived from your Sri Lankan NIC number encoding; verify against your physical NIC.',
        ruleVersion: derived.ruleVersion,
        requiresApplicantConfirmation: true,
        autoConfirmed: false,
        evidenceSummary: `NIC rule ${derived.ruleVersion}`,
        dependsOnFieldKeys: ['nic_number'],
        isUncertain: derived.warnings.length > 0,
      });
    }
  }

  // 5. Correspondence address default ONLY when applicant explicitly indicated same as residential
  if (params.correspondenceSameAsResidential === true && params.residentialAddress) {
    pushIfSafe({
      fieldKey: 'correspondence_address_line1',
      categoryKey: 'correspondence_address',
      label: {
        en: 'Correspondence address',
        si: 'ලිපි හුවමාරු ලිපිනය',
        ta: 'தொடர்பு முகவரி',
      },
      suggestedValue: params.residentialAddress.trim(),
      maskedValue: params.residentialAddress.trim(),
      origin: 'deterministic_derivation',
      originLabel: getPlainOriginLabel('deterministic_derivation', null, 'correspondence_address_line1'),
      reason: 'Copied from your residential address because you selected "Same as residential".',
      ruleVersion: SMART_DEFAULTS_RULE_VERSION,
      requiresApplicantConfirmation: true,
      autoConfirmed: false,
      evidenceSummary: 'Residential address reference',
      dependsOnFieldKeys: ['residential_address_line1', 'correspondence_same_as_residential'],
      isUncertain: false,
    });
  }

  return suggestions;
}
