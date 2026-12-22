import {
  FORMAL_WORKFLOW_MESSAGE_TYPES,
  type BrokerMessageType,
  type StaffMessageAuthorizationInput,
} from './types';

export interface AuthDecision {
  allowed: boolean;
  code:
    | 'ok'
    | 'UNAUTHENTICATED'
    | 'CROSS_USER_FORBIDDEN'
    | 'CROSS_APPLICATION_FORBIDDEN'
    | 'SENDER_IMPERSONATION_BLOCKED'
    | 'STAFF_INACTIVE'
    | 'STAFF_PERMISSION_DENIED'
    | 'BROKER_SCOPE_DENIED'
    | 'ASSIGNMENT_SCOPE_DENIED'
    | 'AAL2_REQUIRED'
    | 'FORMAL_TYPE_FORBIDDEN'
    | 'APPLICANT_READ_RECEIPT_LOCKED';
  message: string;
}

/**
 * Reconciles applicant ownership checks for reading or sending broker messages.
 * Applicants may never impersonate staff or send formal decision/correction messages.
 */
export function authorizeApplicantMessageRead(params: {
  authenticatedUserId: string | null;
  applicationOwnerUserId: string;
  targetApplicationId?: string;
  messageApplicationId?: string;
}): AuthDecision {
  if (!params.authenticatedUserId) {
    return { allowed: false, code: 'UNAUTHENTICATED', message: 'Authentication is required.' };
  }
  if (params.authenticatedUserId !== params.applicationOwnerUserId) {
    return {
      allowed: false,
      code: 'CROSS_USER_FORBIDDEN',
      message: 'You are not authorized to access messages for another applicant.',
    };
  }
  if (
    params.targetApplicationId &&
    params.messageApplicationId &&
    params.targetApplicationId !== params.messageApplicationId
  ) {
    return {
      allowed: false,
      code: 'CROSS_APPLICATION_FORBIDDEN',
      message: 'Message does not belong to the requested application.',
    };
  }
  return { allowed: true, code: 'ok', message: 'Authorized.' };
}

export function authorizeApplicantMessageSend(params: {
  authenticatedUserId: string | null;
  applicationOwnerUserId: string;
  claimedSenderKind?: string;
  messageType: BrokerMessageType;
  claimedRecipientStaffId?: string | null;
}): AuthDecision {
  const base = authorizeApplicantMessageRead(params);
  if (!base.allowed) return base;

  if (params.claimedSenderKind && params.claimedSenderKind !== 'applicant') {
    return {
      allowed: false,
      code: 'SENDER_IMPERSONATION_BLOCKED',
      message: 'Applicants cannot send messages as staff, adviser, or system.',
    };
  }
  if (params.claimedRecipientStaffId) {
    return {
      allowed: false,
      code: 'BROKER_SCOPE_DENIED',
      message: 'Applicants cannot select arbitrary internal staff recipients.',
    };
  }
  if (FORMAL_WORKFLOW_MESSAGE_TYPES.includes(params.messageType)) {
    return {
      allowed: false,
      code: 'FORMAL_TYPE_FORBIDDEN',
      message: 'Applicants cannot issue formal correction requests or decision notifications.',
    };
  }
  return { allowed: true, code: 'ok', message: 'Authorized.' };
}

/**
 * Reconciles staff-to-applicant message authorization matching the existing
 * Admin Dashboard RBAC model (`broker_can_access`, `broker_has_permission`,
 * `broker_owns_application`, `is_senfin_reviewer`).
 * Never relies on untrusted user metadata for staff privileges.
 */
export function authorizeStaffMessageSend(input: StaffMessageAuthorizationInput): AuthDecision {
  if (!input.staffUserId) {
    return { allowed: false, code: 'UNAUTHENTICATED', message: 'Staff session required.' };
  }
  if (!input.isActiveStaff) {
    return {
      allowed: false,
      code: 'STAFF_INACTIVE',
      message: 'Staff account is inactive or disabled.',
    };
  }
  if (input.requireAal2 && input.authenticatedSessionAal !== 'aal2') {
    return {
      allowed: false,
      code: 'AAL2_REQUIRED',
      message: 'Higher authentication assurance (AAL2) is required for this staff action.',
    };
  }
  if (!input.hasSendPermission) {
    return {
      allowed: false,
      code: 'STAFF_PERMISSION_DENIED',
      message: 'Missing required broker messaging permission.',
    };
  }
  if (
    !input.brokerCompanyId ||
    !input.applicationBrokerCompanyId ||
    input.brokerCompanyId !== input.applicationBrokerCompanyId
  ) {
    return {
      allowed: false,
      code: 'BROKER_SCOPE_DENIED',
      message: 'Application is outside the staff member’s authorized broker company scope.',
    };
  }
  if (
    input.brokerBranchId &&
    input.applicationBrokerBranchId &&
    input.brokerBranchId !== input.applicationBrokerBranchId
  ) {
    return {
      allowed: false,
      code: 'BROKER_SCOPE_DENIED',
      message: 'Application is outside the staff member’s authorized branch scope.',
    };
  }
  if (input.requiresAssignmentScope && input.assignedAdviserId !== input.staffUserId) {
    return {
      allowed: false,
      code: 'ASSIGNMENT_SCOPE_DENIED',
      message: 'Application is not assigned to this staff member.',
    };
  }
  return { allowed: true, code: 'ok', message: 'Authorized.' };
}

/**
 * Ensures applicants can only mark inbound broker/adviser/system messages as read —
 * never mutate staff read receipts for applicant-authored messages.
 */
export function authorizeMessageReadReceipt(params: {
  actorKind: 'applicant' | 'staff';
  messageSenderKind: 'applicant' | 'broker_staff' | 'adviser' | 'system';
}): AuthDecision {
  if (params.actorKind === 'applicant' && params.messageSenderKind === 'applicant') {
    return {
      allowed: false,
      code: 'APPLICANT_READ_RECEIPT_LOCKED',
      message: 'Applicants cannot modify staff read receipts on their own outbound messages.',
    };
  }
  if (params.actorKind === 'staff' && params.messageSenderKind !== 'applicant') {
    return {
      allowed: false,
      code: 'APPLICANT_READ_RECEIPT_LOCKED',
      message: 'Staff read receipt tracking applies to inbound applicant messages.',
    };
  }
  return { allowed: true, code: 'ok', message: 'Authorized.' };
}
