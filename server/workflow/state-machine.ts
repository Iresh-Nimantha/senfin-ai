import type { ApplicationStatus } from '../../src/lib/supabase/types';

export type WorkflowTransitionActor = 'applicant' | 'authorized_staff' | 'system';

export interface StatusTransitionRule {
  from: ApplicationStatus;
  to: ApplicationStatus;
  allowedActors: readonly WorkflowTransitionActor[];
  requiresBrokerWorkflow?: boolean;
  description: string;
}

/**
 * Shared authoritative status transition matrix aligned with the Senfin CDS Admin Dashboard.
 * Ordinary applicants can NEVER transition applications to under_review, approved, or rejected,
 * and cannot reopen submitted or terminal applications directly.
 */
export const APPLICATION_STATUS_TRANSITIONS: readonly StatusTransitionRule[] = [
  {
    from: 'draft',
    to: 'in_progress',
    allowedActors: ['applicant', 'system'],
    description: 'Applicant starts completing documents or registration details.',
  },
  {
    from: 'draft',
    to: 'withdrawn',
    allowedActors: ['applicant', 'authorized_staff'],
    description: 'Applicant withdraws an unsubmitted draft application.',
  },
  {
    from: 'in_progress',
    to: 'ready_for_review',
    allowedActors: ['system'],
    description: 'All mandatory requirements and confirmations are complete and verified.',
  },
  {
    from: 'in_progress',
    to: 'withdrawn',
    allowedActors: ['applicant', 'authorized_staff'],
    description: 'Applicant withdraws an in-progress application prior to submission.',
  },
  {
    from: 'ready_for_review',
    to: 'in_progress',
    allowedActors: ['applicant', 'system'],
    description: 'Material edit invalidated a confirmation or introduced a missing requirement.',
  },
  {
    from: 'ready_for_review',
    to: 'submitted',
    allowedActors: ['applicant'],
    description: 'Applicant explicitly accepts final consent and submits (Phase 15 gate required).',
  },
  {
    from: 'ready_for_review',
    to: 'withdrawn',
    allowedActors: ['applicant', 'authorized_staff'],
    description: 'Applicant withdraws before submission.',
  },
  {
    from: 'submitted',
    to: 'under_review',
    allowedActors: ['authorized_staff'],
    description: 'Senfin compliance/broker staff starts reviewing the submitted application.',
  },
  {
    from: 'submitted',
    to: 'in_progress',
    allowedActors: ['authorized_staff'],
    requiresBrokerWorkflow: true,
    description: 'Authorized broker returns application for correction via broker_decision_requests.',
  },
  {
    from: 'under_review',
    to: 'in_progress',
    allowedActors: ['authorized_staff'],
    requiresBrokerWorkflow: true,
    description: 'Authorized broker requests corrections via broker workflow.',
  },
  {
    from: 'under_review',
    to: 'approved',
    allowedActors: ['authorized_staff'],
    description: 'Authorized broker/admin records approval.',
  },
  {
    from: 'under_review',
    to: 'rejected',
    allowedActors: ['authorized_staff'],
    description: 'Authorized broker/admin records rejection.',
  },
] as const;

export const TERMINAL_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  'approved',
  'rejected',
  'withdrawn',
];

export const ACTIVE_RESUME_ELIGIBLE_STATUSES: readonly ApplicationStatus[] = [
  'draft',
  'in_progress',
  'ready_for_review',
];

export function isTerminalApplicationStatus(status: ApplicationStatus): boolean {
  return TERMINAL_APPLICATION_STATUSES.includes(status);
}

export function findTransitionRule(
  from: ApplicationStatus,
  to: ApplicationStatus,
): StatusTransitionRule | undefined {
  return APPLICATION_STATUS_TRANSITIONS.find((rule) => rule.from === from && rule.to === to);
}

export function isTransitionPermitted(params: {
  from: ApplicationStatus;
  to: ApplicationStatus;
  actor: WorkflowTransitionActor;
}): boolean {
  const rule = findTransitionRule(params.from, params.to);
  if (!rule) {
    return false;
  }
  return rule.allowedActors.includes(params.actor);
}
