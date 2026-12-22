import type { FusionResultState } from './types';

/**
 * Applicant-facing state labels separating review state from arbitrary accuracy percentages.
 * Never fabricates calibrated probabilities.
 */
export function getApplicantConfidenceLabel(state: FusionResultState): string {
  switch (state) {
    case 'consistent':
      return 'Consistent extraction';
    case 'locked_confirmed':
      return 'Confirmed by you';
    case 'single_source':
    case 'requires_review':
      return 'Please review';
    case 'conflicting':
      return 'Conflicting information';
    case 'unreadable':
      return 'Unable to read';
    case 'invalid':
      return 'Please review (format issue)';
    case 'missing':
    default:
      return 'Information missing';
  }
}

export interface SeparatedConfidenceSignals {
  ocrEngineReportedScore: number | null;
  modelReportedUncertaintyCount: number;
  independentSourceCount: number;
  hasSupportingEvidence: boolean;
  validationPassed: boolean;
  applicantConfirmed: boolean;
  staffVerified: boolean;
}

/**
 * Explicitly keeps confidence signals separated instead of collapsing them into a fake percentage.
 */
export function buildSeparatedConfidenceSignals(params: {
  ocrEngineReportedScore: number | null;
  uncertaintyReasons: string[];
  independentSourceCount: number;
  hasSupportingEvidence: boolean;
  validationPassed: boolean;
  applicantConfirmed?: boolean;
  staffVerified?: boolean;
}): SeparatedConfidenceSignals {
  return {
    ocrEngineReportedScore: params.ocrEngineReportedScore,
    modelReportedUncertaintyCount: params.uncertaintyReasons.length,
    independentSourceCount: params.independentSourceCount,
    hasSupportingEvidence: params.hasSupportingEvidence,
    validationPassed: params.validationPassed,
    applicantConfirmed: Boolean(params.applicantConfirmed),
    staffVerified: Boolean(params.staffVerified),
  };
}
