import type { ExtractionMethod, SenfinExtractedFieldRecord } from '@/src/lib/supabase/types';

export interface ExtractionEvidenceCandidate {
  fieldKey: string;
  extractionMethod: ExtractionMethod;
  rawValue: string | null;
  normalizedValue: string | null;
  suggestedValue?: string | null;
  confidence: number | null;
  pageRef?: number | null;
  evidenceRef?: string | null;
  engineVersion?: string | null;
  modelVersion?: string | null;
}

export interface ReconciledFieldDecision {
  fieldKey: string;
  status: 'matched' | 'conflict' | 'single_source' | 'missing' | 'locked_confirmed';
  canAutoApply: boolean;
  candidates: ExtractionEvidenceCandidate[];
  reason: string;
}

export function buildExtractionIdempotencyKey(
  documentId: string,
  documentRevision: number,
  method: Exclude<ExtractionMethod, 'manual_entry'>,
  engineVersion: string,
): string {
  return `${documentId}:r${documentRevision}:${method}:${engineVersion}`;
}

function normalizeForComparison(value: string | null): string {
  if (!value) {
    return '';
  }
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Compares independent extraction candidates without EVER silently overwriting
 * an existing applicant-confirmed value.
 */
export function reconcileExtractionCandidates(
  fieldKey: string,
  candidates: ExtractionEvidenceCandidate[],
  existingConfirmed?: SenfinExtractedFieldRecord | null,
): ReconciledFieldDecision {
  if (existingConfirmed && existingConfirmed.confirmed) {
    return {
      fieldKey,
      status: 'locked_confirmed',
      canAutoApply: false,
      candidates,
      reason: 'Field is already confirmed by the applicant and cannot be silently overwritten.',
    };
  }

  const nonEmpty = candidates.filter((c) => normalizeForComparison(c.normalizedValue).length > 0);
  if (nonEmpty.length === 0) {
    return {
      fieldKey,
      status: 'missing',
      canAutoApply: false,
      candidates,
      reason: 'No extraction source produced a value for this field.',
    };
  }

  if (nonEmpty.length === 1) {
    return {
      fieldKey,
      status: 'single_source',
      canAutoApply: false,
      candidates: nonEmpty,
      reason: 'Only one extraction source provided a value; applicant confirmation is required.',
    };
  }

  const uniqueValues = new Set(nonEmpty.map((c) => normalizeForComparison(c.normalizedValue)));
  if (uniqueValues.size === 1) {
    return {
      fieldKey,
      status: 'matched',
      canAutoApply: false, // Even matched fields require applicant review before compliance/submission
      candidates: nonEmpty,
      reason: 'All independent extraction sources agree; ready for applicant confirmation.',
    };
  }

  return {
    fieldKey,
    status: 'conflict',
    canAutoApply: false,
    candidates: nonEmpty,
    reason: 'Independent extraction sources disagree; explicit applicant selection is required.',
  };
}

export const APPROVED_DOCUMENT_TYPES = [
  'nic_front',
  'nic_back',
  'passport_bio',
  'proof_of_address',
  'bank_confirmation',
] as const;

export const PENDING_DOCUMENT_TYPES = ['tin_evidence'] as const;
