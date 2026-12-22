import type { NameMatchOutcome } from './types';
import {
  normalizeNameForComparison,
  stripHonorificsFromTokens,
} from './name-normalizer';

export interface NameMatchResult {
  outcome: NameMatchOutcome;
  reason: string;
  requiresApplicantConfirmation: boolean;
  isGoogleProfileComparison?: boolean;
}

function isInitialToken(token: string): boolean {
  return /^[a-z]$/.test(token);
}

/**
 * Deterministic Sri Lankan name comparator.
 * Distinguishes exact match, normalized match, compatible initials/reordering format,
 * possible match, conflict, and insufficient information.
 * Never rejects legitimate transliteration or initial differences automatically.
 */
export function compareSriLankanNames(
  leftRaw: string | null | undefined,
  rightRaw: string | null | undefined,
  options?: { isGoogleProfileComparison?: boolean },
): NameMatchResult {
  const left = normalizeNameForComparison(leftRaw);
  const right = normalizeNameForComparison(rightRaw);

  if (!left.comparisonKey || !right.comparisonKey) {
    return {
      outcome: 'insufficient_information',
      reason: 'One or both names are missing or empty.',
      requiresApplicantConfirmation: true,
      isGoogleProfileComparison: options?.isGoogleProfileComparison,
    };
  }

  if (left.displayPreserved === right.displayPreserved) {
    return {
      outcome: 'exact_match',
      reason: 'Names match exactly.',
      requiresApplicantConfirmation: true,
      isGoogleProfileComparison: options?.isGoogleProfileComparison,
    };
  }

  if (left.comparisonKey === right.comparisonKey) {
    return {
      outcome: 'normalized_match',
      reason: 'Names match after ignoring casing, punctuation, spacing, and zero-width OCR joiners.',
      requiresApplicantConfirmation: true,
      isGoogleProfileComparison: options?.isGoogleProfileComparison,
    };
  }

  // Strip honorific prefixes solely for comparison
  const lt = stripHonorificsFromTokens(left.tokens).coreTokens;
  const rt = stripHonorificsFromTokens(right.tokens).coreTokens;

  if (lt.length === 0 || rt.length === 0) {
    return {
      outcome: 'insufficient_information',
      reason: 'Unable to compare after removing honorifics.',
      requiresApplicantConfirmation: true,
      isGoogleProfileComparison: options?.isGoogleProfileComparison,
    };
  }

  if (lt.join(' ') === rt.join(' ')) {
    return {
      outcome: 'normalized_match',
      reason: 'Names match after ignoring honorific prefixes.',
      requiresApplicantConfirmation: true,
      isGoogleProfileComparison: options?.isGoogleProfileComparison,
    };
  }

  // Cross-script (e.g., Sinhala or Tamil vs Latin): flag for manual review, never auto-reject or claim exact match
  if (left.script !== right.script && (left.script !== 'latin' || right.script !== 'latin')) {
    return {
      outcome: 'possible_match',
      reason: 'Names appear in different scripts; applicant confirmation is required to verify equivalence.',
      requiresApplicantConfirmation: true,
      isGoogleProfileComparison: options?.isGoogleProfileComparison,
    };
  }

  // Token reordering check (e.g., "Perera Kasun" vs "Kasun Perera")
  const leftSorted = [...lt].sort().join(' ');
  const rightSorted = [...rt].sort().join(' ');
  if (leftSorted === rightSorted) {
    return {
      outcome: 'compatible_format',
      reason: 'Names contain the same words in a different order.',
      requiresApplicantConfirmation: true,
      isGoogleProfileComparison: options?.isGoogleProfileComparison,
    };
  }

  // Initials compatibility check (e.g., "K. A. Perera" vs "Kasun Amal Perera")
  const leftSurname = lt[lt.length - 1];
  const rightSurname = rt[rt.length - 1];
  const leftGiven = lt.slice(0, -1);
  const rightGiven = rt.slice(0, -1);

  if (leftSurname === rightSurname && leftGiven.length > 0 && rightGiven.length > 0) {
    const pairsCompatible = (shorter: string[], longer: string[]): boolean => {
      if (shorter.length > longer.length) return false;
      // Exact positional initials/prefix alignment
      const positional = shorter.every((tok, idx) =>
        tok === longer[idx] ||
        (isInitialToken(tok) && longer[idx].startsWith(tok)) ||
        (isInitialToken(longer[idx]) && tok.startsWith(longer[idx])),
      );
      if (positional && shorter.length === longer.length) return true;
      // Subset compatibility (e.g., "K. Perera" vs "Kasun Amal Perera")
      let pos = 0;
      return shorter.every((tok) => {
        while (pos < longer.length) {
          const cand = longer[pos];
          pos += 1;
          if (
            tok === cand ||
            (isInitialToken(tok) && cand.startsWith(tok)) ||
            (isInitialToken(cand) && tok.startsWith(cand))
          ) {
            return true;
          }
        }
        return false;
      });
    };

    const compat =
      leftGiven.length <= rightGiven.length
        ? pairsCompatible(leftGiven, rightGiven)
        : pairsCompatible(rightGiven, leftGiven);

    if (compat) {
      return {
        outcome: 'compatible_format',
        reason: 'Names appear compatible using initials or shortened given names with the same surname.',
        requiresApplicantConfirmation: true,
        isGoogleProfileComparison: options?.isGoogleProfileComparison,
      };
    }

    return {
      outcome: 'possible_match',
      reason: 'Surnames match, but given names differ and need applicant review.',
      requiresApplicantConfirmation: true,
      isGoogleProfileComparison: options?.isGoogleProfileComparison,
    };
  }

  // Handle "SURNAME, GIVEN" vs "GIVEN SURNAME" initial form
  const rightSet = new Set(rt);
  const overlap = lt.filter((tok) => rightSet.has(tok));
  if (overlap.length >= 1 && lt.length > 1 && rt.length > 1) {
    const hasInitialOverlap = lt.some((tok) =>
      rt.some((rTok) => (isInitialToken(tok) && rTok.startsWith(tok)) || (isInitialToken(rTok) && tok.startsWith(rTok))),
    );
    if (hasInitialOverlap && overlap.some((o) => o.length > 1)) {
      return {
        outcome: 'possible_match',
        reason: 'Names share parts but differ in ordering or spelling; please confirm explicitly.',
        requiresApplicantConfirmation: true,
        isGoogleProfileComparison: options?.isGoogleProfileComparison,
      };
    }
  }

  return {
    outcome: 'conflicting',
    reason: options?.isGoogleProfileComparison
      ? 'Your Google profile name differs from the legal name on your identity document. Your legal document name must be used for CDS registration.'
      : 'Names differ significantly across sources; please review and confirm your legal name.',
    requiresApplicantConfirmation: true,
    isGoogleProfileComparison: options?.isGoogleProfileComparison,
  };
}
