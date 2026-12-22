import { parseSriLankanNic, type NicParseResult } from '../extraction/field-normalizer';
import { NIC_DERIVATION_RULE_VERSION } from './types';

export interface NicDerivationResult {
  parsed: NicParseResult;
  /** Strictly derived DOB from encoded day-of-year — NEVER conflated with visible DOB. */
  derivedDateOfBirth: string | null;
  visibleDateOfBirth: string | null;
  dobComparisonStatus:
    | 'aligned'
    | 'mismatch'
    | 'derived_only'
    | 'visible_only'
    | 'insufficient_data';
  ruleVersion: string;
  requiresApplicantConfirmation: true;
  warnings: string[];
}

/**
 * Reuses Phase 11's deterministic Sri Lankan NIC parser (`parseSriLankanNic`).
 * - Supports old 9-digit+V/X and new 12-digit formats preserving leading zeros.
 * - Keeps derived DOB explicitly separated from visible DOB on the card.
 * - Never invents an official NIC checksum algorithm.
 * - Never infers unrelated sensitive attributes (e.g., gender, nationality, ethnicity, marital status).
 */
export function deriveFromSriLankanNic(params: {
  nicValue: string | null | undefined;
  visibleDob?: string | null | undefined;
}): NicDerivationResult {
  const parsed = parseSriLankanNic(params.nicValue);
  const warnings = [...parsed.warnings];
  const visible = params.visibleDob ? String(params.visibleDob).trim() : null;
  const derived = parsed.derivedDateOfBirth;

  let dobComparisonStatus: NicDerivationResult['dobComparisonStatus'] = 'insufficient_data';

  if (derived && visible) {
    if (derived === visible) {
      dobComparisonStatus = 'aligned';
    } else {
      dobComparisonStatus = 'mismatch';
      warnings.push(
        'Visible date of birth does not match the date encoded in the NIC number; please review both values directly.',
      );
    }
  } else if (derived && !visible) {
    dobComparisonStatus = 'derived_only';
  } else if (!derived && visible) {
    dobComparisonStatus = 'visible_only';
  }

  return {
    parsed,
    derivedDateOfBirth: derived,
    visibleDateOfBirth: visible,
    dobComparisonStatus,
    ruleVersion: NIC_DERIVATION_RULE_VERSION,
    requiresApplicantConfirmation: true,
    warnings,
  };
}
