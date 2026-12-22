export type ProtectedActionName =
  | 'ask_public_questions'
  | 'access_own_conversations'
  | 'access_profile'
  | 'start_registration'
  | 'upload_private_documents'
  | 'run_document_extraction'
  | 'confirm_registration_fields'
  | 'submit_application'
  | 'communicate_with_staff';

export interface AuthorizationEvaluationInput {
  isAuthenticated: boolean;
  phoneVerified: boolean;
  ownsApplication: boolean;
  applicationEditable: boolean;
  liveOnboardingEnabled: boolean;
  documentUploadsEnabled: boolean;
}

export interface AuthorizationDecision {
  allowed: boolean;
  httpStatus: 200 | 401 | 403 | 409;
  reasonCode: string;
  message: string;
}

/**
 * Reusable server-side protected-action authorization guard.
 * Never trusts frontend verification badges or client-supplied flags.
 */
export function evaluateProtectedAction(
  action: ProtectedActionName,
  input: AuthorizationEvaluationInput,
): AuthorizationDecision {
  if (action === 'ask_public_questions') {
    return { allowed: true, httpStatus: 200, reasonCode: 'ok', message: 'Allowed.' };
  }

  if (!input.isAuthenticated) {
    return {
      allowed: false,
      httpStatus: 401,
      reasonCode: 'AUTH_REQUIRED',
      message: 'Sign in with Google to continue.',
    };
  }

  if (action === 'access_own_conversations' || action === 'access_profile') {
    return { allowed: true, httpStatus: 200, reasonCode: 'ok', message: 'Allowed.' };
  }

  // Onboarding actions strictly require Level 2 verified mobile contact
  if (!input.phoneVerified) {
    return {
      allowed: false,
      httpStatus: 403,
      reasonCode: 'PHONE_VERIFICATION_REQUIRED',
      message: 'Verify your mobile number via SMS OTP to continue.',
    };
  }

  if (action === 'start_registration') {
    if (!input.liveOnboardingEnabled) {
      return {
        allowed: false,
        httpStatus: 403,
        reasonCode: 'SECURITY_GATE_ACTIVE',
        message: 'Live onboarding is disabled pending database security remediation.',
      };
    }
    return { allowed: true, httpStatus: 200, reasonCode: 'ok', message: 'Allowed.' };
  }

  if (!input.ownsApplication) {
    return {
      allowed: false,
      httpStatus: 403,
      reasonCode: 'APPLICATION_OWNERSHIP_REQUIRED',
      message: 'Access denied: caller does not own this application.',
    };
  }

  if (action === 'communicate_with_staff') {
    return { allowed: true, httpStatus: 200, reasonCode: 'ok', message: 'Allowed.' };
  }

  if (!input.applicationEditable) {
    return {
      allowed: false,
      httpStatus: 409,
      reasonCode: 'APPLICATION_LOCKED',
      message: 'This application has been submitted and cannot be modified by the applicant.',
    };
  }

  if (action === 'upload_private_documents' || action === 'run_document_extraction') {
    if (!input.documentUploadsEnabled) {
      return {
        allowed: false,
        httpStatus: 403,
        reasonCode: 'UPLOAD_SECURITY_GATE_ACTIVE',
        message: 'Sensitive document uploads remain disabled pending security verification.',
      };
    }
    return { allowed: true, httpStatus: 200, reasonCode: 'ok', message: 'Allowed.' };
  }

  if (!input.liveOnboardingEnabled) {
    return {
      allowed: false,
      httpStatus: 403,
      reasonCode: 'SECURITY_GATE_ACTIVE',
      message: 'Live onboarding writes remain disabled pending security verification.',
    };
  }

  return { allowed: true, httpStatus: 200, reasonCode: 'ok', message: 'Allowed.' };
}
