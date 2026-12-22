import type { BrokerSummary } from './types';

export interface ExistingBrokerAssignment {
  companyCode: string | null;
  branchId: string | null;
  adviserId: string | null;
  adviserDisplayName: string | null;
  branchDisplayName: string | null;
}

/**
 * Resolves internal broker routing conservatively without inventing staff assignments.
 * Preserves existing valid assignments; places unassigned applications cleanly into
 * the approved unassigned review queue.
 */
export function resolveBrokerHandoverSummary(params: {
  existingAssignment?: ExistingBrokerAssignment | null;
  staffReviewFlags: readonly string[];
}): BrokerSummary {
  const existing = params.existingAssignment ?? null;
  const hasAdviser = Boolean(existing?.adviserId);
  return {
    companyCode: existing?.companyCode ?? null,
    brokerDisplayName: 'Senfin Securities Limited',
    branchId: existing?.branchId ?? null,
    branchDisplayName: existing?.branchDisplayName ?? null,
    adviserId: existing?.adviserId ?? null,
    assignedAdviserName: existing?.adviserDisplayName ?? null,
    reviewQueue: hasAdviser ? 'assigned_adviser' : 'unassigned_review_queue',
    assignmentStatus: hasAdviser ? 'assigned' : 'pending_staff_assignment',
    staffReviewFlags: [...new Set(params.staffReviewFlags)].sort(),
  };
}
