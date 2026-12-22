import type { AddressMatchOutcome } from './types';
import { normalizeSriLankanAddress } from './address-normalizer';

export interface AddressMatchResult {
  outcome: AddressMatchOutcome;
  reason: string;
  tokenOverlapRatio: number;
  requiresApplicantConfirmation: boolean;
}

/**
 * Compares two Sri Lankan addresses conservatively.
 * Never claims two distinct house numbers or postal codes are the same location.
 */
export function compareSriLankanAddresses(
  leftRaw: string | null | undefined,
  rightRaw: string | null | undefined,
): AddressMatchResult {
  const left = normalizeSriLankanAddress(leftRaw);
  const right = normalizeSriLankanAddress(rightRaw);

  if (!left.comparisonKey || !right.comparisonKey) {
    return {
      outcome: 'insufficient_information',
      reason: 'One or both addresses are missing.',
      tokenOverlapRatio: 0,
      requiresApplicantConfirmation: true,
    };
  }

  if (left.originalPreserved === right.originalPreserved) {
    return {
      outcome: 'exact_match',
      reason: 'Addresses match exactly.',
      tokenOverlapRatio: 1,
      requiresApplicantConfirmation: true,
    };
  }

  if (left.comparisonKey === right.comparisonKey) {
    return {
      outcome: 'normalized_match',
      reason: 'Addresses match after normalizing punctuation, spacing, and common street abbreviations.',
      tokenOverlapRatio: 1,
      requiresApplicantConfirmation: true,
    };
  }

  // Distinct street numbers or distinct postal codes indicate conflicting residential locations
  if (left.streetNumber && right.streetNumber && left.streetNumber !== right.streetNumber) {
    return {
      outcome: 'conflicting',
      reason: 'Street or premises numbers differ between the two addresses.',
      tokenOverlapRatio: 0,
      requiresApplicantConfirmation: true,
    };
  }
  if (left.postalCode && right.postalCode && left.postalCode !== right.postalCode) {
    return {
      outcome: 'conflicting',
      reason: 'Postal codes differ between the two addresses.',
      tokenOverlapRatio: 0,
      requiresApplicantConfirmation: true,
    };
  }

  const leftSet = new Set(left.tokens);
  const rightSet = new Set(right.tokens);
  let shared = 0;
  for (const tok of leftSet) {
    if (rightSet.has(tok)) shared += 1;
  }
  const denom = Math.max(leftSet.size, rightSet.size, 1);
  const ratio = shared / denom;

  if (ratio >= 0.7 && left.streetNumber === right.streetNumber) {
    return {
      outcome: 'likely_same_location',
      reason: 'Addresses share the same premises number and most locality details; please confirm formatting.',
      tokenOverlapRatio: Number(ratio.toFixed(2)),
      requiresApplicantConfirmation: true,
    };
  }

  return {
    outcome: 'conflicting',
    reason: 'Addresses differ across documents; please confirm your current residential address.',
    tokenOverlapRatio: Number(ratio.toFixed(2)),
    requiresApplicantConfirmation: true,
  };
}
