import type { ApplicationStatus } from '../../src/lib/supabase/types';
import {
  findTransitionRule,
  isTerminalApplicationStatus,
  type WorkflowTransitionActor,
} from './state-machine';

export interface TransitionDecision {
  allowed: boolean;
  code:
    | 'ok'
    | 'SAME_STATUS'
    | 'TERMINAL_STATUS_LOCKED'
    | 'INVALID_TRANSITION'
    | 'ACTOR_NOT_AUTHORIZED'
    | 'REVISION_CONFLICT'
    | 'BROKER_WORKFLOW_REQUIRED'
    | 'SUBMISSION_PHASE_GATED';
  httpStatus: number;
  message: string;
  recoveryAction: string | null;
}

/**
 * Enforces allowed state transitions, actor boundaries, optimistic concurrency revisions,
 * and Phase 15 submission gating.
 */
export function evaluateStatusTransition(params: {
  fromStatus: ApplicationStatus;
  toStatus: ApplicationStatus;
  actor: WorkflowTransitionActor;
  expectedRevision: number;
  currentRevision: number;
  finalSubmissionEnabled?: boolean;
  hasBrokerDecisionRequest?: boolean;
}): TransitionDecision {
  if (params.expectedRevision !== params.currentRevision) {
    return {
      allowed: false,
      code: 'REVISION_CONFLICT',
      httpStatus: 409,
      message: `Application changed (expected revision ${params.expectedRevision}, current revision ${params.currentRevision}). Refresh before retrying.`,
      recoveryAction: 'refresh_workflow',
    };
  }

  if (params.fromStatus === params.toStatus) {
    return {
      allowed: true,
      code: 'SAME_STATUS',
      httpStatus: 200,
      message: `Application is already in '${params.toStatus}' status.`,
      recoveryAction: null,
    };
  }

  if (isTerminalApplicationStatus(params.fromStatus)) {
    return {
      allowed: false,
      code: 'TERMINAL_STATUS_LOCKED',
      httpStatus: 409,
      message: `Application in terminal status '${params.fromStatus}' cannot be reopened or transitioned.`,
      recoveryAction: 'contact_senfin_support',
    };
  }

  const rule = findTransitionRule(params.fromStatus, params.toStatus);
  if (!rule) {
    return {
      allowed: false,
      code: 'INVALID_TRANSITION',
      httpStatus: 409,
      message: `Transition from '${params.fromStatus}' to '${params.toStatus}' is not permitted.`,
      recoveryAction: 'refresh_workflow',
    };
  }

  if (!rule.allowedActors.includes(params.actor)) {
    return {
      allowed: false,
      code: 'ACTOR_NOT_AUTHORIZED',
      httpStatus: 403,
      message: `Actor '${params.actor}' is not authorized to move application from '${params.fromStatus}' to '${params.toStatus}'.`,
      recoveryAction: 'await_staff_review',
    };
  }

  if (rule.requiresBrokerWorkflow && !params.hasBrokerDecisionRequest) {
    return {
      allowed: false,
      code: 'BROKER_WORKFLOW_REQUIRED',
      httpStatus: 409,
      message: 'Returning a submitted application for correction requires an authorized broker decision request.',
      recoveryAction: 'await_broker_request',
    };
  }

  if (params.toStatus === 'submitted' && !params.finalSubmissionEnabled) {
    return {
      allowed: false,
      code: 'SUBMISSION_PHASE_GATED',
      httpStatus: 403,
      message: 'Final CDS application submission is scheduled for Phase 15 and remains disabled until consent and submission verification complete.',
      recoveryAction: 'prepare_submission_review',
    };
  }

  return {
    allowed: true,
    code: 'ok',
    httpStatus: 200,
    message: rule.description,
    recoveryAction: null,
  };
}
