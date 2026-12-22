export interface AssignmentContextSnapshot {
  applicationId: string;
  brokerCompanyId: string | null;
  brokerBranchId: string | null;
  investmentAdviserId: string | null;
  hasAssignment: boolean;
  routingQueue: 'assigned_adviser' | 'unassigned_review_queue';
  updatedAt: string;
}

/**
 * Normalizes broker assignment routing for communication eligibility.
 * Preserves unassigned applications cleanly without fabricating a staff assignment.
 */
export function resolveAssignmentRoutingContext(params: {
  applicationId: string;
  brokerCompanyId?: string | null;
  brokerBranchId?: string | null;
  investmentAdviserId?: string | null;
  updatedAt?: string;
}): AssignmentContextSnapshot {
  const hasAssignment = Boolean(params.brokerCompanyId);
  return {
    applicationId: params.applicationId,
    brokerCompanyId: params.brokerCompanyId ?? null,
    brokerBranchId: params.brokerBranchId ?? null,
    investmentAdviserId: params.investmentAdviserId ?? null,
    hasAssignment,
    routingQueue: params.investmentAdviserId ? 'assigned_adviser' : 'unassigned_review_queue',
    updatedAt: params.updatedAt ?? new Date().toISOString(),
  };
}
