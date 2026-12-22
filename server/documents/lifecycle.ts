import type {
  DbDocumentStatus,
  DocumentLifecycleState,
  QualityOverallStatus,
} from './types';

/**
 * Deterministic mapping from 14 logical lifecycle states to the 6 existing
 * Admin-Dashboard-compatible senfin_documents.status constraint values.
 */
export const LIFECYCLE_TO_DB_STATUS: Readonly<Record<DocumentLifecycleState, DbDocumentStatus>> = {
  awaiting_upload: 'uploaded',
  uploading: 'uploaded',
  uploaded: 'uploaded',
  validating: 'processing',
  assessing_quality: 'processing',
  classifying: 'processing',
  needs_confirmation: 'needs_review',
  needs_replacement: 'rejected',
  ready_for_extraction: 'queued',
  queued: 'queued',
  processing: 'processing',
  processed: 'processed',
  failed: 'needs_review',
  superseded: 'rejected',
};

export const ALLOWED_LIFECYCLE_TRANSITIONS: Readonly<
  Record<DocumentLifecycleState, readonly DocumentLifecycleState[]>
> = {
  awaiting_upload: ['uploading', 'uploaded', 'failed', 'superseded'],
  uploading: ['uploaded', 'failed', 'superseded'],
  uploaded: ['validating', 'queued', 'failed', 'superseded'],
  validating: ['assessing_quality', 'needs_replacement', 'failed', 'superseded'],
  assessing_quality: ['classifying', 'needs_replacement', 'needs_confirmation', 'failed', 'superseded'],
  classifying: ['ready_for_extraction', 'needs_confirmation', 'needs_replacement', 'failed', 'superseded'],
  needs_confirmation: ['ready_for_extraction', 'needs_replacement', 'superseded'],
  needs_replacement: ['superseded', 'validating'],
  ready_for_extraction: ['queued', 'superseded', 'needs_replacement'],
  queued: ['processing', 'failed', 'superseded', 'needs_replacement'],
  processing: ['processed', 'needs_confirmation', 'needs_replacement', 'failed', 'superseded'],
  processed: ['superseded'],
  failed: ['validating', 'queued', 'needs_replacement', 'superseded'],
  superseded: [],
};

export function canTransitionDocumentLifecycle(
  from: DocumentLifecycleState,
  to: DocumentLifecycleState,
): boolean {
  if (from === to) {
    return true;
  }
  return ALLOWED_LIFECYCLE_TRANSITIONS[from].includes(to);
}

export function mapLifecycleToDbStatus(state: DocumentLifecycleState): DbDocumentStatus {
  return LIFECYCLE_TO_DB_STATUS[state];
}

export function resolveLifecycleAfterInspection(params: {
  qualityStatus: QualityOverallStatus;
  requiresReplacement: boolean;
  requiresConfirmation: boolean;
}): DocumentLifecycleState {
  if (params.requiresReplacement || params.qualityStatus === 'requires_retake') {
    return 'needs_replacement';
  }
  if (params.requiresConfirmation || params.qualityStatus === 'requires_review') {
    return 'needs_confirmation';
  }
  return 'ready_for_extraction';
}

/**
 * Single authoritative idempotency key convention for extraction_jobs so DB triggers
 * and application code never enqueue duplicate extraction work for the same document version.
 */
export function buildExtractionJobIdempotencyKey(params: {
  applicationId: string;
  documentId: string;
  documentVersion: number;
  checksumSha256: string;
}): string {
  return `extract:${params.applicationId}:${params.documentId}:v${params.documentVersion}:${params.checksumSha256.slice(0, 16)}`;
}

export function buildProcessingJobIdempotencyKey(params: {
  documentId: string;
  checksumSha256: string;
  pipelineVersion: string;
}): string {
  return `docproc:${params.documentId}:${params.pipelineVersion}:${params.checksumSha256.slice(0, 16)}`;
}

/**
 * Determines whether a document can be deleted directly by an applicant under retention rules.
 * Submitted or immutable KYC evidence cannot be deleted by applicants.
 */
export function canApplicantDeleteDocument(params: {
  applicationEditable: boolean;
  lifecycleState: DocumentLifecycleState;
  hasExtractionResult: boolean;
}): { allowed: boolean; reason: string } {
  if (!params.applicationEditable) {
    return {
      allowed: false,
      reason: 'Documents attached to submitted or locked applications cannot be deleted.',
    };
  }
  if (params.lifecycleState === 'superseded') {
    return {
      allowed: false,
      reason: 'Superseded document versions are preserved for audit retention.',
    };
  }
  if (params.hasExtractionResult && params.lifecycleState === 'processed') {
    return {
      allowed: false,
      reason: 'Processed KYC evidence must be replaced with a new version rather than deleted.',
    };
  }
  return { allowed: true, reason: 'Eligible for removal.' };
}
