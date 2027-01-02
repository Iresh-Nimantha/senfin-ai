/**
 * Explicit application-level phone verification states.
 * Never written as unsupported database status values.
 */
export const PHONE_VERIFICATION_STATES = [
  'unverified',
  'requesting_code',
  'code_sent',
  'verifying',
  'verified',
  'invalid_code',
  'expired_code',
  'rate_limited',
  'delivery_failed',
  'number_conflict',
  'session_expired',
  'verification_failed',
] as const;

export type PhoneVerificationState = (typeof PHONE_VERIFICATION_STATES)[number];

/**
 * Conceptual verification levels (Levels 0–5).
 * Google auth or SMS OTP never proves legal identity or CDS approval.
 */
export const VERIFICATION_LEVELS = {
  GUEST: 0,
  AUTHENTICATED_GOOGLE: 1,
  VERIFIED_MOBILE: 2,
  DOCUMENTS_VALIDATED: 3,
  APPLICANT_CONFIRMED: 4,
  BROKER_IDENTITY_VERIFIED: 5,
} as const;

export type VerificationLevel = (typeof VERIFICATION_LEVELS)[keyof typeof VERIFICATION_LEVELS];

export interface OtpPolicyConfig {
  otpLength: number;
  resendCooldownSeconds: number;
  codeExpirySeconds: number;
  maxVerifyAttemptsPerWindow: number;
  maxSendRequestsPerHour: number;
}

export const DEFAULT_OTP_POLICY: OtpPolicyConfig = {
  otpLength: 6,
  resendCooldownSeconds: 60,
  codeExpirySeconds: 300,
  maxVerifyAttemptsPerWindow: 5,
  maxSendRequestsPerHour: 5,
};

export interface VerificationStatusPayload {
  isAuthenticated: boolean;
  verificationLevel: VerificationLevel;
  verificationState: PhoneVerificationState;
  phoneVerificationRequired: boolean;
  phoneVerified: boolean;
  maskedPhoneNumber: string | null;
  pendingMaskedPhoneNumber: string | null;
  phoneVerifiedAt: string | null;
  verificationMethod: 'supabase_phone_otp' | 'staff_assisted_whatsapp' | null;
  smsProviderConfigured: boolean;
  resendCooldownSeconds: number;
  otpPolicy: Pick<OtpPolicyConfig, 'otpLength' | 'resendCooldownSeconds' | 'codeExpirySeconds'>;
  nextVerificationAction:
    | 'sign_in_google'
    | 'verify_mobile_number'
    | 'proceed_to_onboarding'
    | 'none';
  humanAssistedVerificationEnabled: false;
}

/**
 * Disabled boundary contract for future broker-approved human-assisted contact verification
 * (e.g., staff-assisted WhatsApp verification). Never acts as an automatic bypass for SMS OTP.
 */
export interface HumanAssistedVerificationContract {
  enabled: false;
  requiresAuthenticatedApplicant: true;
  requiresSingleUseShortLivedRef: true;
  requiresAuthorizedStaffApproval: true;
  requiresAuditRecord: true;
  method: 'staff_assisted_whatsapp';
}

export function deriveVerificationLevel(params: {
  isAuthenticated: boolean;
  phoneVerified: boolean;
  hasValidatedDocuments?: boolean;
  hasConfirmedApplication?: boolean;
  brokerIdentityVerified?: boolean;
}): VerificationLevel {
  if (!params.isAuthenticated) {
    return VERIFICATION_LEVELS.GUEST;
  }
  if (params.brokerIdentityVerified) {
    return VERIFICATION_LEVELS.BROKER_IDENTITY_VERIFIED;
  }
  if (params.hasConfirmedApplication) {
    return VERIFICATION_LEVELS.APPLICANT_CONFIRMED;
  }
  if (params.hasValidatedDocuments) {
    return VERIFICATION_LEVELS.DOCUMENTS_VALIDATED;
  }
  if (params.phoneVerified) {
    return VERIFICATION_LEVELS.VERIFIED_MOBILE;
  }
  return VERIFICATION_LEVELS.AUTHENTICATED_GOOGLE;
}
