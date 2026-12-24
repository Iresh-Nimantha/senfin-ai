import type { PendingTaskRef } from '../agent/response-schema';
import type { ApplicantContextSummary } from '../../src/lib/auth/types';
import { mapDbStageToDefaultUiStage } from '../../src/lib/onboarding/stage-mapping';
import type { PendingTaskRecord } from './types';

const TASK_MAX_AGE_MS = 14 * 86_400_000; // 14 days

/**
 * Revalidates a candidate pending task against authoritative applicant/application state.
 * Stale, completed, or unauthorized tasks are rejected rather than shown as active.
 */
export function revalidatePendingTask(
  candidate: PendingTaskRef | null,
  applicantContext: ApplicantContextSummary,
  source: PendingTaskRecord['source'] = 'active_thread',
  nowMs = Date.now(),
): PendingTaskRecord | null {
  if (!candidate) {
    return null;
  }

  const createdMs = Date.parse(candidate.createdAtIso);
  if (!Number.isNaN(createdMs) && nowMs - createdMs > TASK_MAX_AGE_MS) {
    return null;
  }

  // Phone verification task is completed once authoritative profile says verified
  if (candidate.taskType === 'phone_verification' && (!applicantContext.phoneVerificationRequired || applicantContext.phoneVerified)) {
    return null;
  }

  // Registration start task is superseded once an application exists or is submitted
  if (
    candidate.taskType === 'registration_start' &&
    applicantContext.hasApplication &&
    applicantContext.applicationStatus !== 'draft'
  ) {
    return null;
  }

  // If application is already approved or rejected, editing tasks are stale
  const terminalStatuses = ['approved', 'rejected', 'completed', 'submitted'];
  if (
    applicantContext.applicationStatus &&
    terminalStatuses.includes(applicantContext.applicationStatus) &&
    (candidate.taskType === 'document_upload' ||
      candidate.taskType === 'field_correction' ||
      candidate.taskType === 'category_confirmation')
  ) {
    return null;
  }

  return {
    taskType: candidate.taskType,
    stage: candidate.stage,
    summary: candidate.summary,
    createdAtIso: candidate.createdAtIso,
    source,
    revalidated: true,
    staleReason: null,
  };
}

/**
 * Derives an authoritative next-step pending task when no explicit chat task exists.
 * Never claims an unverified step succeeded and never auto-executes mutations.
 */
export function derivePendingTaskFromApplicantState(
  ctx: ApplicantContextSummary,
): PendingTaskRecord | null {
  if (!ctx.isAuthenticated) {
    return null;
  }
  const nowIso = new Date().toISOString();
  if (ctx.phoneVerificationRequired && !ctx.phoneVerified) {
    return {
      taskType: 'phone_verification',
      stage: 'identity_contact',
      summary: 'Verify your Sri Lankan (+94) mobile number to unlock onboarding steps.',
      createdAtIso: nowIso,
      source: 'application_state',
      revalidated: true,
    };
  }
  if (ctx.hasApplication && ctx.applicationStatus === 'draft') {
    const uiStage =
      ctx.currentStage === 'verify' ||
      ctx.currentStage === 'complete' ||
      ctx.currentStage === 'review'
        ? mapDbStageToDefaultUiStage(ctx.currentStage)
        : (ctx.currentStage ?? 'identity_contact');
    return {
      taskType: 'application_review',
      stage: uiStage,
      summary: 'Resume your draft CDS onboarding application when ready.',
      createdAtIso: nowIso,
      source: 'application_state',
      revalidated: true,
    };
  }
  return null;
}
