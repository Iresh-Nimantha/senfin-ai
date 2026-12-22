import { isActiveCorrectionStatus } from './correction-lifecycle';
import {
  getWorkingRevisionForApp,
  listCorrectionRequestsForApp,
  listSubmissionVersionsForApp,
} from './correction-repository';
import type { CorrectionResubmissionRecord } from './types';

export interface CorrectionRecoveryState {
  hasActiveCorrections: boolean;
  canResumeWorkingRevision: boolean;
  workingRevisionNumber: number;
  savedFieldCount: number;
  savedReplacementDocCount: number;
  savedClarificationCount: number;
  latestResubmission: CorrectionResubmissionRecord | null;
  requiresRefreshDueToVersionChange: boolean;
  recommendedAction:
    | 'resume_correction'
    | 'view_resubmission_receipt'
    | 'refresh_staff_updates'
    | 'none';
  recoveryMessage: string;
}

/**
 * Restores authoritative correction state after browser refresh, network loss,
 * expired preparation, or a lost HTTP response following a committed resubmission.
 */
export function resolveCorrectionRecoveryState(params: {
  applicationId: string;
  ownerUserId: string;
  expectedWorkingRevision?: number;
}): CorrectionRecoveryState {
  const requests = listCorrectionRequestsForApp(params.applicationId, params.ownerUserId);
  const active = requests.filter((r) => isActiveCorrectionStatus(r.requestStatus));
  const workingRev = getWorkingRevisionForApp(params.applicationId, params.ownerUserId);
  const versions = listSubmissionVersionsForApp(params.applicationId, params.ownerUserId);
  const latestResub =
    versions.length > 1 ? versions[versions.length - 1] : null;

  if (active.length === 0 && latestResub) {
    return {
      hasActiveCorrections: false,
      canResumeWorkingRevision: false,
      workingRevisionNumber: workingRev?.workingRevisionNumber ?? 0,
      savedFieldCount: 0,
      savedReplacementDocCount: 0,
      savedClarificationCount: 0,
      latestResubmission: latestResub,
      requiresRefreshDueToVersionChange: false,
      recommendedAction: 'view_resubmission_receipt',
      recoveryMessage: `Your corrections were already submitted as ${latestResub.submissionReference}. Do not resubmit again.`,
    };
  }

  if (active.length > 0 && workingRev && workingRev.status === 'active') {
    const stale =
      params.expectedWorkingRevision !== undefined &&
      params.expectedWorkingRevision !== workingRev.workingRevisionNumber;

    return {
      hasActiveCorrections: true,
      canResumeWorkingRevision: true,
      workingRevisionNumber: workingRev.workingRevisionNumber,
      savedFieldCount: Object.keys(workingRev.proposedFieldValues).length,
      savedReplacementDocCount: Object.values(workingRev.replacementDocuments).reduce(
        (sum, list) => sum + list.filter((d) => d.isActive).length,
        0,
      ),
      savedClarificationCount: workingRev.clarifications.length,
      latestResubmission: latestResub,
      requiresRefreshDueToVersionChange: stale,
      recommendedAction: stale ? 'refresh_staff_updates' : 'resume_correction',
      recoveryMessage: stale
        ? 'Your correction state changed in another tab or by broker staff. Refreshed to latest working revision.'
        : 'Your saved correction changes are preserved and ready to continue.',
    };
  }

  return {
    hasActiveCorrections: active.length > 0,
    canResumeWorkingRevision: false,
    workingRevisionNumber: 0,
    savedFieldCount: 0,
    savedReplacementDocCount: 0,
    savedClarificationCount: 0,
    latestResubmission: latestResub,
    requiresRefreshDueToVersionChange: false,
    recommendedAction: active.length > 0 ? 'resume_correction' : 'none',
    recoveryMessage:
      active.length > 0
        ? 'Active broker correction requests are ready to review.'
        : 'No active correction session to recover.',
  };
}
