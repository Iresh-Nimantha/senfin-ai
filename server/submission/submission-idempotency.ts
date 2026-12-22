import type { IdempotencyEntry } from './types';

/**
 * Evaluates idempotency key lookup bound to (ownerUserId, applicationId, snapshotHash).
 * - Identical key + identical snapshotHash -> returns original committed submission ID.
 * - Identical key + different snapshotHash -> hard conflict rejected.
 */
export function evaluateSubmissionIdempotency(params: {
  existing: IdempotencyEntry | null;
  ownerUserId: string;
  applicationId: string;
  snapshotHash: string;
}):
  | { action: 'proceed' }
  | { action: 'replay'; submissionId: string }
  | { action: 'conflict'; message: string } {
  if (!params.existing) return { action: 'proceed' };
  if (
    params.existing.ownerUserId !== params.ownerUserId ||
    params.existing.applicationId !== params.applicationId ||
    params.existing.snapshotHash !== params.snapshotHash
  ) {
    return {
      action: 'conflict',
      message: 'Idempotency key has already been used for different submission content.',
    };
  }
  return { action: 'replay', submissionId: params.existing.submissionId };
}
