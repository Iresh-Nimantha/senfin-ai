import type { IntentRoutingResult } from './intent-router';
import type { PendingTaskRef } from './response-schema';

/**
 * Pure task-continuity manager preserving pending onboarding tasks across informational interruptions.
 * Never restarts registration simply because the applicant asks a side question (e.g., "What is CDS?").
 */
export function resolvePendingTask(params: {
  routing: IntentRoutingResult;
  currentPendingTask: PendingTaskRef | null;
  hasApplication: boolean;
  phoneVerified: boolean;
  nowIso?: string;
}): PendingTaskRef | null {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const { routing, currentPendingTask, hasApplication, phoneVerified } = params;

  if (routing.primaryIntent === 'registration_start' && !hasApplication) {
    return {
      taskType: phoneVerified ? 'registration_start' : 'phone_verification',
      stage: phoneVerified ? 'document_collection' : 'identity_contact',
      summary: phoneVerified
        ? 'Start CDS account registration'
        : 'Verify Sri Lankan mobile number before starting registration',
      createdAtIso: nowIso,
    };
  }

  if (routing.primaryIntent === 'phone_verification' && !phoneVerified) {
    return {
      taskType: 'phone_verification',
      stage: 'identity_contact',
      summary: 'Verify Sri Lankan mobile number via SMS OTP',
      createdAtIso: nowIso,
    };
  }

  if (routing.primaryIntent === 'document_upload' && hasApplication) {
    return {
      taskType: 'document_upload',
      stage: 'document_collection',
      summary: 'Prepare required document upload',
      createdAtIso: nowIso,
    };
  }

  if (routing.primaryIntent === 'field_correction' && hasApplication) {
    return {
      taskType: 'field_correction',
      stage: 'missing_info_validation',
      summary: 'Review and correct registration fields',
      createdAtIso: nowIso,
    };
  }

  if (routing.primaryIntent === 'category_confirmation' && hasApplication) {
    return {
      taskType: 'category_confirmation',
      stage: 'missing_info_validation',
      summary: 'Confirm reviewed application category',
      createdAtIso: nowIso,
    };
  }

  // Informational interruptions preserve the existing pending task unchanged!
  if (
    currentPendingTask &&
    (routing.primaryIntent === 'cds_information' ||
      routing.primaryIntent === 'senfin_information' ||
      routing.primaryIntent === 'document_requirements' ||
      routing.primaryIntent === 'broker_information' ||
      routing.primaryIntent === 'registration_requirements' ||
      routing.primaryIntent === 'general_question' ||
      routing.primaryIntent === 'unrelated_question' ||
      routing.primaryIntent === 'registration_resume' ||
      routing.isContinuation)
  ) {
    return currentPendingTask;
  }

  return currentPendingTask;
}

/**
 * Resolves lightweight pronoun references ("that", "him", "her", "continue") using actual context.
 */
export function buildReferenceResolutionHint(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  pendingTask: PendingTaskRef | null;
  hasAssignedAdviser: boolean;
}): string | null {
  const hints: string[] = [];
  const lower = params.message.toLowerCase();

  if (/\b(him|her|them|adviser|advisor)\b/.test(lower) && params.hasAssignedAdviser) {
    hints.push('The pronoun may refer to the applicant’s assigned investment adviser (verify via get_assigned_adviser).');
  }

  const lastAssistant = [...params.history].reverse().find((m) => m.role === 'assistant');
  if (/\b(that|it|this|those)\b/.test(lower) && lastAssistant) {
    const snippet = lastAssistant.content.slice(0, 140).replace(/\s+/g, ' ');
    hints.push(`Resolve "that/it/this" against the previous assistant topic: "${snippet}..."`);
  }

  if (/\b(continue|resume|proceed)\b/.test(lower) && params.pendingTask) {
    hints.push(`Resume pending task: ${params.pendingTask.summary} (stage: ${params.pendingTask.stage ?? 'identity_contact'}).`);
  }

  return hints.length > 0 ? hints.join(' ') : null;
}
