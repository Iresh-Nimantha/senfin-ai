import { normalizeDate } from '../extraction/field-normalizer';

export interface DateValidationResult {
  valid: boolean;
  normalizedIso: string | null;
  status: 'valid' | 'ambiguous' | 'invalid' | 'future_date' | 'missing';
  issues: string[];
}

/**
 * Reuses Phase 11 `normalizeDate` and adds reconciliation checks (future-date rejection
 * relative to a deterministic reference date, calendar validity, and ambiguity flagging).
 */
export function validateIsoOrRawDate(
  raw: string | null | undefined,
  options?: { allowFuture?: boolean; referenceDateIso?: string },
): DateValidationResult {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { valid: false, normalizedIso: null, status: 'missing', issues: ['date_missing'] };
  }

  const normalized = normalizeDate(raw);
  if (normalized.validationStatus === 'ambiguous') {
    return {
      valid: false,
      normalizedIso: null,
      status: 'ambiguous',
      issues: normalized.uncertaintyReasons,
    };
  }
  if (normalized.validationStatus !== 'valid' || !normalized.normalizedValue) {
    return {
      valid: false,
      normalizedIso: null,
      status: 'invalid',
      issues: normalized.uncertaintyReasons,
    };
  }

  const iso = normalized.normalizedValue;
  if (!options?.allowFuture) {
    const refIso = (options?.referenceDateIso ?? new Date().toISOString()).slice(0, 10);
    if (iso > refIso) {
      return {
        valid: false,
        normalizedIso: iso,
        status: 'future_date',
        issues: ['date_cannot_be_in_the_future'],
      };
    }
  }

  return {
    valid: true,
    normalizedIso: iso,
    status: 'valid',
    issues: [],
  };
}
