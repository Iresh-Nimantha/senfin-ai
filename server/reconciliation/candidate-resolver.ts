import {
  getSourcePriorityRank,
  isOriginAllowedForField,
  isProtectedOrigin,
} from './source-priority-policy';
import type { ReconciliationCandidate } from './types';

export interface CandidateResolutionOutcome {
  selectedCandidate: ReconciliationCandidate | null;
  protectedConfirmed: boolean;
  hasConflict: boolean;
  conflictingCandidates: ReconciliationCandidate[];
  requiresReview: boolean;
  reason: string;
}

function normalizedComparable(candidate: ReconciliationCandidate): string {
  return String(candidate.normalizedValue ?? candidate.value ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolves multiple candidates for a single registration field using field-specific
 * source priority policy while strictly protecting applicant-confirmed / staff-corrected values.
 */
export function resolveFieldCandidates(params: {
  fieldKey: string;
  candidates: ReconciliationCandidate[];
}): CandidateResolutionOutcome {
  const allowed = params.candidates.filter(
    (c) =>
      isOriginAllowedForField(params.fieldKey, c.origin) &&
      (c.normalizedValue ?? c.value) !== null &&
      String(c.normalizedValue ?? c.value ?? '').trim().length > 0,
  );

  if (allowed.length === 0) {
    return {
      selectedCandidate: null,
      protectedConfirmed: false,
      hasConflict: false,
      conflictingCandidates: [],
      requiresReview: false,
      reason: 'No eligible candidates available.',
    };
  }

  // Sort by field-specific priority rank (lower = higher authority), newest observation as tiebreaker
  const sorted = [...allowed].sort((a, b) => {
    const rankDiff = getSourcePriorityRank(params.fieldKey, a.origin) - getSourcePriorityRank(params.fieldKey, b.origin);
    if (rankDiff !== 0) return rankDiff;
    return b.observedAt.localeCompare(a.observedAt);
  });

  // Confirmed or authorized staff values are protected against silent overwrite
  const protectedCand = sorted.find((c) => isProtectedOrigin(c.origin));
  if (protectedCand) {
    const protectedVal = normalizedComparable(protectedCand);
    const contradicting = sorted.filter(
      (c) =>
        c.candidateId !== protectedCand.candidateId &&
        !isProtectedOrigin(c.origin) &&
        normalizedComparable(c) !== protectedVal,
    );
    return {
      selectedCandidate: protectedCand,
      protectedConfirmed: true,
      hasConflict: contradicting.length > 0,
      conflictingCandidates: contradicting.length > 0 ? [protectedCand, ...contradicting] : [],
      requiresReview: contradicting.length > 0,
      reason:
        contradicting.length > 0
          ? 'New document value differs from your confirmed value; your confirmed value remains protected until you choose to update it.'
          : 'Protected confirmed value retained.',
    };
  }

  // Compare distinct normalized values across candidates
  const uniqueValues = new Map<string, ReconciliationCandidate>();
  for (const cand of sorted) {
    const key = normalizedComparable(cand);
    if (!uniqueValues.has(key)) {
      uniqueValues.set(key, cand);
    }
  }

  if (uniqueValues.size > 1) {
    return {
      selectedCandidate: sorted[0],
      protectedConfirmed: false,
      hasConflict: true,
      conflictingCandidates: Array.from(uniqueValues.values()),
      requiresReview: true,
      reason: 'Multiple sources reported different values; applicant review is required.',
    };
  }

  return {
    selectedCandidate: sorted[0],
    protectedConfirmed: false,
    hasConflict: false,
    conflictingCandidates: [],
    requiresReview: sorted[0].validationStatus !== 'valid',
    reason: 'All available candidates agree on this value.',
  };
}
