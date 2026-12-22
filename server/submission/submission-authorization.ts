import { APPLICANT_EDITABLE_STATUSES, type ApplicationStatus } from '../../src/lib/supabase/types';

export interface AuthorizationCheckInput {
  authenticatedUserId: string;
  applicationOwnerUserId: string;
  applicationStatus: ApplicationStatus;
  hasCommittedSubmission: boolean;
}

export function isApplicationEditableByApplicant(params: {
  applicationStatus: ApplicationStatus;
  hasCommittedSubmission: boolean;
}): boolean {
  if (params.hasCommittedSubmission) return false;
  return APPLICANT_EDITABLE_STATUSES.includes(params.applicationStatus);
}

export function authorizeApplicantMutation(
  input: AuthorizationCheckInput,
):
  | { allowed: true }
  | { allowed: false; code: 'FORBIDDEN' | 'APPLICATION_LOCKED_POST_SUBMISSION'; message: string } {
  if (input.authenticatedUserId !== input.applicationOwnerUserId) {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'You are not authorized to access or modify this application.',
    };
  }
  if (!isApplicationEditableByApplicant(input)) {
    return {
      allowed: false,
      code: 'APPLICATION_LOCKED_POST_SUBMISSION',
      message:
        'This application has already been submitted or closed and cannot be edited directly. Use an approved correction or withdrawal request.',
    };
  }
  return { allowed: true };
}

export function authorizeApplicantRead(params: {
  authenticatedUserId: string;
  applicationOwnerUserId: string;
}): { allowed: true } | { allowed: false; code: 'FORBIDDEN'; message: string } {
  if (params.authenticatedUserId !== params.applicationOwnerUserId) {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'Cross-user application access is forbidden.',
    };
  }
  return { allowed: true };
}
