import type { QuestionnaireDataType, QuestionnaireInputType } from './types';

/**
 * Strict allowlist of dynamic input components.
 * Arbitrary executable input types or HTML templates are rejected.
 */
export const ALLOWED_INPUT_TYPES: ReadonlySet<QuestionnaireInputType> = new Set([
  'text',
  'textarea',
  'email',
  'phone',
  'numeric',
  'currency',
  'date',
  'select',
  'searchable_select',
  'radio',
  'checkbox',
  'multi_select',
  'address',
  'bank_selector',
  'branch_selector',
  'document_upload',
  'evidence_review',
  'conflict_resolution',
  'confirmation',
]);

/**
 * Fields that MUST be stored and validated strictly as strings to preserve leading zeros.
 */
export const STRING_IDENTIFIER_FIELDS: ReadonlySet<string> = new Set([
  'nic_number',
  'tin_number',
  'dividend_bank_account',
  'residential_postal_code',
  'correspondence_postal_code',
  'bank_code',
  'branch_code',
]);

export function resolveSafeInputType(
  requested: string | undefined,
  fallback: QuestionnaireInputType = 'text',
): QuestionnaireInputType {
  if (requested && ALLOWED_INPUT_TYPES.has(requested as QuestionnaireInputType)) {
    return requested as QuestionnaireInputType;
  }
  return fallback;
}

export function resolveFieldDataType(fieldKey: string, inputType: QuestionnaireInputType): QuestionnaireDataType {
  if (STRING_IDENTIFIER_FIELDS.has(fieldKey)) {
    return 'identifier_string';
  }
  switch (inputType) {
    case 'checkbox':
    case 'confirmation':
      return 'boolean';
    case 'date':
      return 'date';
    case 'multi_select':
      return 'string_array';
    case 'numeric':
    case 'currency':
      return 'number';
    case 'address':
      return 'address_object';
    default:
      return 'string';
  }
}

export function shouldPreserveLeadingZeros(fieldKey: string): boolean {
  return STRING_IDENTIFIER_FIELDS.has(fieldKey);
}
