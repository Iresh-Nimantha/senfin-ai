import type { EvidenceDependencyGroup, ExtractionCandidate } from './types';

export interface CandidateComparisonSummary {
  fieldKey: string;
  nonEmptyCandidates: ExtractionCandidate[];
  independentGroups: EvidenceDependencyGroup[];
  independentSourceCount: number;
  comparableValues: Map<string, ExtractionCandidate[]>;
  distinctNormalizedValues: string[];
  hasConflict: boolean;
  hasDependentOnlyAgreement: boolean;
  conflictReason: string | null;
}

function normalizeForComparison(value: string | null): string {
  if (!value) return '';
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Compares extraction candidates while honoring evidence dependency groups.
 * OCR text and Groq/deterministic extraction derived from THAT SAME OCR text share
 * dependencyGroup='ocr_tesseract' and are NEVER double-counted as independent verification.
 */
export function compareFieldCandidates(
  fieldKey: string,
  candidates: ExtractionCandidate[],
): CandidateComparisonSummary {
  const nonEmpty = candidates.filter(
    (c) => normalizeForComparison(c.normalizedValue ?? c.rawValue).length > 0,
  );

  const comparableValues = new Map<string, ExtractionCandidate[]>();
  const groups = new Set<EvidenceDependencyGroup>();

  for (const cand of nonEmpty) {
    groups.add(cand.dependencyGroup);
    const key = normalizeForComparison(cand.normalizedValue ?? cand.rawValue);
    const list = comparableValues.get(key) ?? [];
    list.push(cand);
    comparableValues.set(key, list);
  }

  const distinctNormalizedValues = Array.from(comparableValues.keys());
  const independentGroups = Array.from(groups);
  const independentSourceCount = independentGroups.length;
  const hasConflict = distinctNormalizedValues.length > 1;
  const hasDependentOnlyAgreement =
    !hasConflict && nonEmpty.length > 1 && independentSourceCount === 1;

  let conflictReason: string | null = null;
  if (hasConflict) {
    const methodLabels = Array.from(new Set(nonEmpty.map((c) => c.sourceMethod))).join(', ');
    conflictReason = `Extraction sources (${methodLabels}) produced ${distinctNormalizedValues.length} differing values for ${fieldKey}.`;
  }

  return {
    fieldKey,
    nonEmptyCandidates: nonEmpty,
    independentGroups,
    independentSourceCount,
    comparableValues,
    distinctNormalizedValues,
    hasConflict,
    hasDependentOnlyAgreement,
    conflictReason,
  };
}
