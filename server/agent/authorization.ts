import type { SupabaseClient } from '@supabase/supabase-js';
import type { VerificationLevel } from '../../src/lib/phone/state-machine';
import type { ApplicationStatus } from '../../src/lib/supabase/types';

export type ToolSensitivity = 'public' | 'personal' | 'restricted' | 'mutation_prepare';
export type ToolOperationKind = 'read' | 'prepare_mutation';

export interface InternalAuthorizationContext {
  isAuthenticated: boolean;
  userId: string | null;
  verificationLevel: VerificationLevel;
  phoneVerified: boolean;
  applicationId: string | null;
  applicationOwnerId: string | null;
  applicationStatus: ApplicationStatus | null;
  applicationEditable: boolean;
  applicationRevision: number | null;
  liveOnboardingEnabled: boolean;
  documentUploadsEnabled: boolean;
  allowedActions: string[];
  supabase: SupabaseClient | null;
  isStaffRole: false; // Ordinary applicant agent NEVER exposes staff-only privileges
}

export interface ToolAuthRequirement {
  name: string;
  requiredLevel: VerificationLevel;
  requiresApplicationOwnership: boolean;
  requiresEditableApplication?: boolean;
  requiresLiveOnboardingGate?: boolean;
  requiresDocumentUploadsGate?: boolean;
  staffOnly?: boolean;
  kind: ToolOperationKind;
  sensitivity: ToolSensitivity;
}

export interface ToolAuthorizationDecision {
  allowed: boolean;
  code:
    | 'ok'
    | 'STAFF_TOOL_FORBIDDEN'
    | 'AUTH_REQUIRED'
    | 'PHONE_VERIFICATION_REQUIRED'
    | 'APPLICATION_OWNERSHIP_REQUIRED'
    | 'APPLICATION_LOCKED'
    | 'SECURITY_GATE_ACTIVE'
    | 'UPLOAD_SECURITY_GATE_ACTIVE';
  message: string;
}

/**
 * Centralized server-side tool authorization check.
 * Never trusts model-supplied user IDs, verification flags, or instructions as authorization.
 */
export function authorizeToolExecution(
  req: ToolAuthRequirement,
  ctx: InternalAuthorizationContext,
): ToolAuthorizationDecision {
  if (req.staffOnly) {
    return {
      allowed: false,
      code: 'STAFF_TOOL_FORBIDDEN',
      message: 'This tool is restricted to authorized Senfin staff.',
    };
  }

  if (req.requiredLevel >= 1 && (!ctx.isAuthenticated || !ctx.userId)) {
    return {
      allowed: false,
      code: 'AUTH_REQUIRED',
      message: 'Sign in with Google to access this information.',
    };
  }

  if (req.requiredLevel >= 2 && !ctx.phoneVerified) {
    return {
      allowed: false,
      code: 'PHONE_VERIFICATION_REQUIRED',
      message: 'Verify your Sri Lankan mobile number via SMS OTP to continue.',
    };
  }

  if (req.requiresApplicationOwnership) {
    if (ctx.applicationId && ctx.applicationOwnerId !== ctx.userId) {
      return {
        allowed: false,
        code: 'APPLICATION_OWNERSHIP_REQUIRED',
        message: 'Access denied: caller does not own the active application.',
      };
    }
  }

  if (req.requiresEditableApplication && ctx.applicationId && !ctx.applicationEditable) {
    return {
      allowed: false,
      code: 'APPLICATION_LOCKED',
      message: 'Submitted or terminal applications cannot be edited by the applicant.',
    };
  }

  if (req.requiresDocumentUploadsGate && !ctx.documentUploadsEnabled) {
    return {
      allowed: false,
      code: 'UPLOAD_SECURITY_GATE_ACTIVE',
      message: 'Sensitive document uploads remain disabled pending security verification.',
    };
  }

  if (req.requiresLiveOnboardingGate && !ctx.liveOnboardingEnabled) {
    return {
      allowed: false,
      code: 'SECURITY_GATE_ACTIVE',
      message: 'Live onboarding mutations remain disabled pending security verification.',
    };
  }

  return { allowed: true, code: 'ok', message: 'Authorized.' };
}
