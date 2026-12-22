import { normalizeTin } from '../extraction/field-normalizer';
import { compareSriLankanNames } from './name-matcher';

export interface TinReconciliationResult {
  normalizedTin: string | null;
  validationStatus: 'valid_format_pending_rule' | 'invalid_format' | 'missing' | 'pending_rule_approval';
  taxpayerNameMatch: ReturnType<typeof compareSriLankanNames> | null;
  /** Always false: official TIN applicability/format rules remain explicitly marked pending approval where unconfirmed. */
  inferredFromNic: false;
  warnings: string[];
}

/**
 * Reuses Phase 11 `normalizeTin`.
 * - NEVER derives or guesses a TIN from NIC.
 * - Marks official regulatory validation status honestly as pending rule approval when unconfirmed.
 * - Never auto-confirms tax residency or FATCA/CRS declarations.
 */
export function validateAndReconcileTin(params: {
  tinValue: string | null | undefined;
  taxpayerName?: string | null | undefined;
  identityLegalName?: string | null | undefined;
  tinValuesFromOtherDocs?: Array<string | null | undefined>;
}): TinReconciliationResult {
  const warnings: string[] = [];

  if (!params.tinValue || !String(params.tinValue).trim()) {
    return {
      normalizedTin: null,
      validationStatus: 'missing',
      taxpayerNameMatch: null,
      inferredFromNic: false,
      warnings: ['TIN evidence has not been provided. Mandatory applicability rule remains pending official confirmation.'],
    };
  }

  const normalized = normalizeTin(params.tinValue);
  if (normalized.validationStatus !== 'valid' || !normalized.normalizedValue) {
    return {
      normalizedTin: normalized.normalizedValue,
      validationStatus: 'invalid_format',
      taxpayerNameMatch: null,
      inferredFromNic: false,
      warnings: [...normalized.uncertaintyReasons, 'TIN format could not be confirmed; please review against your tax document.'],
    };
  }

  const otherNormalized = (params.tinValuesFromOtherDocs ?? [])
    .map((v) => normalizeTin(v).normalizedValue)
    .filter((v): v is string => Boolean(v));
  if (otherNormalized.some((other) => other !== normalized.normalizedValue)) {
    warnings.push('Multiple TIN values were found across documents; please confirm which TIN is valid.');
  }

  const taxpayerNameMatch =
    params.taxpayerName || params.identityLegalName
      ? compareSriLankanNames(params.identityLegalName, params.taxpayerName)
      : null;

  if (taxpayerNameMatch && taxpayerNameMatch.outcome === 'conflicting') {
    warnings.push('Taxpayer name on TIN evidence differs from the identity document name.');
  }

  warnings.push('Official CDS TIN mandatory/format validation rule is marked pending approval; value requires explicit confirmation.');

  return {
    normalizedTin: normalized.normalizedValue,
    validationStatus: 'valid_format_pending_rule',
    taxpayerNameMatch,
    inferredFromNic: false,
    warnings,
  };
}
