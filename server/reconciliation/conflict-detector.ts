import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import { maskSensitiveValue } from '../extraction/extraction-policy';
import type {
  ConflictSeverity,
  ConflictType,
  FieldConflictRecord,
  ReconciliationCandidate,
} from './types';
import { RECONCILIATION_RULES_VERSION } from './types';

const SENSITIVE_FIELD_KEYS = new Set([
  'nic_number',
  'dividend_bank_account',
  'tin_number',
  'verified_phone_number',
  'date_of_birth',
]);

export function safeMaskForField(fieldKey: string, value: string | null | undefined): string {
  if (!value) return 'Not available';
  if (SENSITIVE_FIELD_KEYS.has(fieldKey)) {
    return maskSensitiveValue(value) ?? 'Masked';
  }
  return String(value);
}

/**
 * Deterministic conflict severity classification.
 * Never logs or places raw sensitive identifiers inside `safeMetadata`.
 */
export function classifyConflictSeverity(params: {
  conflictType: ConflictType;
  involvesConfirmedValue: boolean;
  isCompatibleFormat?: boolean;
}): ConflictSeverity {
  if (params.conflictType === 'confirmed_value_vs_new_document') {
    return 'blocking';
  }
  if (params.isCompatibleFormat && (params.conflictType === 'name_mismatch' || params.conflictType === 'initials_mismatch')) {
    return 'informational';
  }
  switch (params.conflictType) {
    case 'nic_number_mismatch':
    case 'bank_account_mismatch':
    case 'date_of_birth_mismatch':
    case 'nic_derived_dob_mismatch':
    case 'tin_mismatch':
      return 'blocking';
    case 'account_holder_mismatch':
    case 'bank_branch_mismatch':
      return 'requires_staff_review';
    case 'address_mismatch':
    case 'name_mismatch':
    case 'initials_mismatch':
    case 'source_reliability_conflict':
    default:
      return params.involvesConfirmedValue ? 'blocking' : 'warning';
  }
}

export function buildFieldConflictRecord(params: {
  applicationId: string;
  fieldKey: string;
  categoryKey: FieldCategory;
  conflictType: ConflictType;
  candidates: ReconciliationCandidate[];
  explanation: Record<SupportedLocale, string>;
  involvesConfirmedValue?: boolean;
  isCompatibleFormat?: boolean;
  revision?: number;
  nowIso?: string;
}): FieldConflictRecord {
  const involvesConfirmed =
    params.involvesConfirmedValue ??
    params.candidates.some((c) => c.origin === 'applicant_confirmed' || c.origin === 'authorized_staff_correction');
  const involvesIdentityDoc = params.candidates.some(
    (c) => c.documentType === 'nic_front' || c.documentType === 'nic_back' || c.documentType === 'passport_bio',
  );
  const severity = classifyConflictSeverity({
    conflictType: params.conflictType,
    involvesConfirmedValue: involvesConfirmed,
    isCompatibleFormat: params.isCompatibleFormat,
  });

  // Deterministic conflictId keyed by app + field + type + candidate signatures
  const digest = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        a: params.applicationId,
        f: params.fieldKey,
        t: params.conflictType,
        c: params.candidates.map((c) => c.candidateId).sort(),
      }),
    )
    .digest('hex')
    .slice(0, 16);

  const allowedResolutionActions: FieldConflictRecord['allowedResolutionActions'] =
    severity === 'informational'
      ? ['acknowledge_info', 'select_candidate', 'enter_corrected_value']
      : severity === 'requires_staff_review'
        ? ['select_candidate', 'enter_corrected_value', 'replace_document', 'request_staff_review']
        : ['select_candidate', 'enter_corrected_value', 'replace_document', 'request_staff_review'];

  return {
    conflictId: `conf_${digest}`,
    applicationId: params.applicationId,
    fieldKey: params.fieldKey,
    categoryKey: params.categoryKey,
    conflictType: params.conflictType,
    severity,
    resolutionStatus: 'unresolved',
    explanation: params.explanation,
    maskedCandidates: params.candidates.map((c) => ({
      candidateId: c.candidateId,
      sourceLabel: c.sourceLabel,
      origin: c.origin,
      maskedValue: c.maskedValue ?? safeMaskForField(params.fieldKey, c.normalizedValue ?? c.value),
      documentId: c.documentId,
      documentType: c.documentType,
    })),
    safeMetadata: {
      candidateCount: params.candidates.length,
      involvesConfirmedValue: involvesConfirmed,
      involvesIdentityDocument: involvesIdentityDoc,
      ruleVersion: RECONCILIATION_RULES_VERSION,
    },
    allowedResolutionActions,
    detectedAt: params.nowIso ?? new Date().toISOString(),
    resolvedAt: null,
    resolvedByUserId: null,
    resolvedByRole: null,
    resolutionNote: null,
    revision: params.revision ?? 1,
  };
}
