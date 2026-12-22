import { compareFieldCandidates } from './candidate-comparison';
import { getApplicantConfidenceLabel } from './confidence-policy';
import { sanitizeEvidenceRegion } from './evidence-validator';
import { maskSensitiveValue } from './extraction-policy';
import type {
  ExtractionCandidate,
  FieldFusionResult,
  FieldProvenanceRecord,
  FusionResultState,
} from './types';

export interface ExistingConfirmedFieldInfo {
  fieldKey: string;
  confirmedValue: string;
  confirmedAt: string;
}

/**
 * Deterministic hybrid extraction fusion engine.
 * - Never auto-confirms extracted values (canAutoConfirm is always false).
 * - Never silently overwrites existing applicant-confirmed values.
 * - Never counts dependent OCR + LLM-from-OCR passes as independent verification.
 * - Preserves ALL candidates and provenance metadata for applicant & staff review.
 */
export function fuseFieldCandidates(params: {
  fieldKey: string;
  registryFieldKey: string | null;
  sensitive: boolean;
  candidates: ExtractionCandidate[];
  transformations?: string[];
  existingConfirmed?: ExistingConfirmedFieldInfo | null;
}): FieldFusionResult {
  const { fieldKey, registryFieldKey, sensitive, candidates, existingConfirmed } = params;

  if (existingConfirmed) {
    return {
      fieldKey,
      registryFieldKey,
      state: 'locked_confirmed',
      applicantLabel: getApplicantConfidenceLabel('locked_confirmed'),
      suggestedValue: existingConfirmed.confirmedValue,
      maskedDisplayValue: sensitive
        ? maskSensitiveValue(existingConfirmed.confirmedValue)
        : existingConfirmed.confirmedValue,
      selectedCandidateId: null,
      independentSourceCount: 0,
      hasConflict: false,
      conflictReason: null,
      validationIssues: [],
      uncertaintyReasons: [],
      requiresApplicantConfirmation: false,
      canAutoConfirm: false,
      candidates,
      provenance: null,
      existingConfirmedProtected: true,
    };
  }

  const comparison = compareFieldCandidates(fieldKey, candidates);
  const allUnreadable =
    candidates.length > 0 &&
    candidates.every((c) => c.validationStatus === 'unreadable' && !c.rawValue);

  if (comparison.nonEmptyCandidates.length === 0) {
    const state: FusionResultState = allUnreadable ? 'unreadable' : 'missing';
    return {
      fieldKey,
      registryFieldKey,
      state,
      applicantLabel: getApplicantConfidenceLabel(state),
      suggestedValue: null,
      maskedDisplayValue: null,
      selectedCandidateId: null,
      independentSourceCount: 0,
      hasConflict: false,
      conflictReason: null,
      validationIssues: [],
      uncertaintyReasons: candidates.flatMap((c) => c.uncertaintyReasons),
      requiresApplicantConfirmation: true,
      canAutoConfirm: false,
      candidates,
      provenance: null,
      existingConfirmedProtected: false,
    };
  }

  const validationIssues = comparison.nonEmptyCandidates
    .filter((c) => c.validationStatus === 'invalid' || c.validationStatus === 'ambiguous')
    .flatMap((c) => c.uncertaintyReasons);
  const uncertaintyReasons = Array.from(
    new Set(comparison.nonEmptyCandidates.flatMap((c) => c.uncertaintyReasons)),
  );

  // Pick a representative candidate strictly for suggestion provenance (preferring independent valid source)
  const validCandidates = comparison.nonEmptyCandidates.filter(
    (c) => c.validationStatus === 'valid',
  );
  const bestCandidate =
    validCandidates.find((c) => c.sourceMethod === 'native_pdf') ??
    validCandidates.find((c) => c.sourceMethod === 'groq_vision') ??
    validCandidates[0] ??
    comparison.nonEmptyCandidates[0];

  let state: FusionResultState;
  let selectionReason: string;

  if (comparison.hasConflict) {
    state = 'conflicting';
    selectionReason = 'Conflict detected across sources; candidate shown for comparison only.';
  } else if (validCandidates.length === 0) {
    state = bestCandidate.validationStatus === 'ambiguous' ? 'requires_review' : 'invalid';
    selectionReason = 'Candidate retained for review despite validation or ambiguity warning.';
  } else if (comparison.independentSourceCount >= 2) {
    state = 'consistent';
    selectionReason = `Agreed across ${comparison.independentSourceCount} independent evidence sources.`;
  } else {
    state = 'single_source';
    selectionReason = comparison.hasDependentOnlyAgreement
      ? 'Candidates share the same underlying evidence source; explicit applicant review required.'
      : 'Derived from a single evidence source; explicit applicant review required.';
  }

  const suggestedValue = state === 'conflicting' ? null : (bestCandidate.normalizedValue ?? bestCandidate.rawValue);
  const safeRegion = sanitizeEvidenceRegion(bestCandidate.sourceRegion);

  const provenance: FieldProvenanceRecord = {
    documentId: bestCandidate.documentId,
    documentVersion: bestCandidate.documentVersion,
    pageNumber: bestCandidate.sourcePage,
    sourceText: bestCandidate.supportingText,
    sourceRegion: safeRegion,
    extractionMethod: bestCandidate.sourceMethod,
    engineOrModel: bestCandidate.modelIdentifier ?? bestCandidate.engineIdentifier,
    extractedAt: bestCandidate.createdAt,
    transformations: params.transformations ?? [],
    selectionReason,
  };

  return {
    fieldKey,
    registryFieldKey,
    state,
    applicantLabel: getApplicantConfidenceLabel(state),
    suggestedValue,
    maskedDisplayValue: suggestedValue
      ? sensitive
        ? maskSensitiveValue(suggestedValue)
        : suggestedValue
      : null,
    selectedCandidateId: state === 'conflicting' ? null : bestCandidate.candidateId,
    independentSourceCount: comparison.independentSourceCount,
    hasConflict: comparison.hasConflict,
    conflictReason: comparison.conflictReason,
    validationIssues: Array.from(new Set(validationIssues)),
    uncertaintyReasons,
    requiresApplicantConfirmation: true,
    canAutoConfirm: false,
    candidates,
    provenance,
    existingConfirmedProtected: false,
  };
}
