import type { FieldOriginType } from './types';

/**
 * Field-specific authoritative source priority policy.
 * Deliberately rejects one universal source order for every field.
 * Lower rank number = higher authority among UNCONFIRMED candidates.
 * Confirmed / locked values are ALWAYS protected by `PROTECTED_ORIGINS` and never silently overwritten.
 */
export const PROTECTED_ORIGINS: ReadonlySet<FieldOriginType> = new Set([
  'applicant_confirmed',
  'authorized_staff_correction',
]);

const DEFAULT_FALLBACK_ORDER: readonly FieldOriginType[] = [
  'authorized_staff_correction',
  'applicant_confirmed',
  'applicant_entered',
  'document_extracted',
  'structured_ai_candidate',
  'vision_candidate',
  'ocr_candidate',
  'deterministic_derivation',
  'approved_reference_data',
  'verified_contact',
  'authenticated_account',
];

const FIELD_PRIORITY_MAP: Readonly<Record<string, readonly FieldOriginType[]>> = {
  // Legal name comes from identity docs — NEVER Google profile display name
  full_legal_name: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'document_extracted',
    'vision_candidate',
    'structured_ai_candidate',
    'ocr_candidate',
    'applicant_entered',
  ],
  name_with_initials: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'document_extracted',
    'applicant_entered',
    'deterministic_derivation',
  ],
  surname: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'document_extracted',
    'applicant_entered',
    'deterministic_derivation',
  ],
  nic_number: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'document_extracted',
    'vision_candidate',
    'structured_ai_candidate',
    'ocr_candidate',
    'applicant_entered',
  ],
  // Visible NIC DOB takes priority over derived DOB, which serves as verification/suggestion
  date_of_birth: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'document_extracted',
    'vision_candidate',
    'structured_ai_candidate',
    'ocr_candidate',
    'deterministic_derivation',
    'applicant_entered',
  ],
  // Verified mobile strictly comes from Supabase Phone OTP verification
  verified_phone_number: [
    'verified_contact',
    'authorized_staff_correction',
  ],
  // Email comes from authenticated Google/Supabase account
  email_address: [
    'authenticated_account',
    'authorized_staff_correction',
    'applicant_confirmed',
  ],
  residential_address_line1: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'applicant_entered',
    'document_extracted',
    'structured_ai_candidate',
    'vision_candidate',
    'ocr_candidate',
  ],
  correspondence_address_line1: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'applicant_entered',
    'deterministic_derivation',
    'document_extracted',
  ],
  dividend_bank_account: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'document_extracted',
    'vision_candidate',
    'structured_ai_candidate',
    'ocr_candidate',
    'applicant_entered',
  ],
  bank_name: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'approved_reference_data',
    'document_extracted',
    'applicant_entered',
  ],
  bank_branch_name: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'approved_reference_data',
    'document_extracted',
    'applicant_entered',
  ],
  tin_number: [
    'authorized_staff_correction',
    'applicant_confirmed',
    'document_extracted',
    'vision_candidate',
    'structured_ai_candidate',
    'ocr_candidate',
    'applicant_entered',
  ],
  employment_status: ['authorized_staff_correction', 'applicant_confirmed', 'applicant_entered'],
  source_of_funds: ['authorized_staff_correction', 'applicant_confirmed', 'applicant_entered'],
  pep_declaration: ['authorized_staff_correction', 'applicant_confirmed', 'applicant_entered'],
  cds_terms_consent: ['applicant_confirmed', 'applicant_entered'],
};

/**
 * Explicitly forbidden origin assignments — prevents Google profile display names
 * from masquerading as verified legal names or unverified manual input from bypassing phone OTP.
 */
export function isOriginAllowedForField(fieldKey: string, origin: FieldOriginType): boolean {
  if (fieldKey === 'full_legal_name' && origin === 'authenticated_account') {
    return false;
  }
  if (fieldKey === 'verified_phone_number' && origin !== 'verified_contact' && origin !== 'authorized_staff_correction') {
    return false;
  }
  if (fieldKey === 'tin_number' && origin === 'deterministic_derivation') {
    return false;
  }
  return true;
}

export function getSourcePriorityRank(fieldKey: string, origin: FieldOriginType): number {
  const order = FIELD_PRIORITY_MAP[fieldKey] ?? DEFAULT_FALLBACK_ORDER;
  const idx = order.indexOf(origin);
  return idx >= 0 ? idx : order.length + 10;
}

export function isProtectedOrigin(origin: FieldOriginType | null | undefined): boolean {
  return origin ? PROTECTED_ORIGINS.has(origin) : false;
}

export function getFieldSourcePriorityPolicy(fieldKey: string): readonly FieldOriginType[] {
  return FIELD_PRIORITY_MAP[fieldKey] ?? DEFAULT_FALLBACK_ORDER;
}
