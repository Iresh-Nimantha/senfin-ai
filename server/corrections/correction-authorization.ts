import type { ApplicationStatus } from '../../src/lib/supabase/types';
import { resolveApplicationStatusDuringCorrection } from './correction-lifecycle';
import type { CorrectionRequestRecord, StaffCorrectionActorContext } from './types';

export interface AuthDecision {
  allowed: boolean;
  code:
    | 'OK'
    | 'STAFF_ACCOUNT_INACTIVE'
    | 'MISSING_PERMISSION'
    | 'APPLICATION_OUT_OF_SCOPE'
    | 'BROKER_SCOPE_MISMATCH'
    | 'ASSIGNMENT_REVISION_MISMATCH'
    | 'AAL2_REQUIRED'
    | 'STATUS_NOT_CORRECTABLE'
    | 'SUBMISSION_VERSION_MISMATCH'
    | 'CROSS_USER_FORBIDDEN'
    | 'APPLICANT_CANNOT_ISSUE_CORRECTION';
  message: string;
}

const REQUIRED_STAFF_CORRECTION_PERMISSION = 'corrections.manage';

/**
 * Authorizes ONLY verified active staff accounts to issue, resolve, reopen, or cancel
 * formal broker correction requests. Applicants and LLMs are strictly rejected.
 */
export function authorizeStaffCorrectionAction(params: {
  actor: StaffCorrectionActorContext;
  applicationId: string;
  applicationOwnerUserId: string;
  applicationBrokerCompanyId: string | null;
  applicationBranchId: string | null;
  applicationAssignmentRevision: number;
  applicationStatus: ApplicationStatus;
  currentSubmissionId: string;
  targetSubmissionId: string;
}): AuthDecision {
  if (params.actor.staffUserId === params.applicationOwnerUserId) {
    return {
      allowed: false,
      code: 'APPLICANT_CANNOT_ISSUE_CORRECTION',
      message: 'Applicants cannot issue or resolve formal correction requests against their own application.',
    };
  }
  if (!params.actor.isActiveStaffAccount) {
    return {
      allowed: false,
      code: 'STAFF_ACCOUNT_INACTIVE',
      message: 'Staff account is inactive or unverified.',
    };
  }
  if (params.actor.aalLevel !== 'aal2') {
    return {
      allowed: false,
      code: 'AAL2_REQUIRED',
      message: 'Stronger authentication assurance (AAL2) is required to issue or resolve formal corrections.',
    };
  }
  if (!params.actor.permissions.includes(REQUIRED_STAFF_CORRECTION_PERMISSION)) {
    return {
      allowed: false,
      code: 'MISSING_PERMISSION',
      message: `Missing required RBAC permission '${REQUIRED_STAFF_CORRECTION_PERMISSION}'.`,
    };
  }
  if (
    params.applicationBrokerCompanyId &&
    params.actor.brokerCompanyId !== params.applicationBrokerCompanyId
  ) {
    return {
      allowed: false,
      code: 'BROKER_SCOPE_MISMATCH',
      message: 'Staff broker company scope does not match the application.',
    };
  }
  if (
    params.applicationBranchId &&
    params.actor.branchId &&
    params.actor.branchId !== params.applicationBranchId
  ) {
    return {
      allowed: false,
      code: 'BROKER_SCOPE_MISMATCH',
      message: 'Staff branch scope does not match the application.',
    };
  }
  if (!params.actor.assignedApplicationIds.includes(params.applicationId)) {
    return {
      allowed: false,
      code: 'APPLICATION_OUT_OF_SCOPE',
      message: 'Staff member is not assigned to this application.',
    };
  }
  if (params.actor.expectedAssignmentRevision !== params.applicationAssignmentRevision) {
    return {
      allowed: false,
      code: 'ASSIGNMENT_REVISION_MISMATCH',
      message: 'Application assignment changed; please refresh before issuing corrections.',
    };
  }
  const statusCheck = resolveApplicationStatusDuringCorrection(params.applicationStatus);
  if (!statusCheck.allowed) {
    return {
      allowed: false,
      code: 'STATUS_NOT_CORRECTABLE',
      message: statusCheck.reason,
    };
  }
  if (params.currentSubmissionId !== params.targetSubmissionId) {
    return {
      allowed: false,
      code: 'SUBMISSION_VERSION_MISMATCH',
      message: 'Correction request references an outdated submission version.',
    };
  }
  return { allowed: true, code: 'OK', message: 'Authorized.' };
}

export function authorizeApplicantCorrectionAccess(params: {
  authenticatedUserId: string;
  applicationOwnerUserId: string;
  request?: CorrectionRequestRecord | null;
}): AuthDecision {
  if (params.authenticatedUserId !== params.applicationOwnerUserId) {
    return {
      allowed: false,
      code: 'CROSS_USER_FORBIDDEN',
      message: 'You are not authorized to access correction requests for another applicant.',
    };
  }
  if (params.request && params.request.ownerUserId !== params.authenticatedUserId) {
    return {
      allowed: false,
      code: 'CROSS_USER_FORBIDDEN',
      message: 'Correction request belongs to a different applicant.',
    };
  }
  return { allowed: true, code: 'OK', message: 'Authorized.' };
}
