import type {
  IdentityVerificationStatus,
  PhoneVerificationMethod,
  ProfileRecord,
} from '@/src/lib/supabase/types';

/**
 * Explicitly separates OAuth display identity, verified legal identity,
 * entered contact info, and server-verified phone ownership.
 */
export interface SeparatedIdentityView {
  userId: string;
  oauthDisplayName: string | null;
  confirmedLegalName: string | null;
  authenticatedEmail: string | null;
  enteredPhoneNumber: string | null;
  verifiedPhoneNumber: string | null;
  phoneVerificationMethod: PhoneVerificationMethod | null;
  identityVerificationStatus: IdentityVerificationStatus;
}

export function deriveIdentityView(
  profile: ProfileRecord,
  authUser?: {
    email?: string | null;
    user_metadata?: { full_name?: string | null; name?: string | null } | null;
  } | null,
): SeparatedIdentityView {
  const metaDisplayName =
    (typeof authUser?.user_metadata?.full_name === 'string' &&
      authUser.user_metadata.full_name.trim()) ||
    (typeof authUser?.user_metadata?.name === 'string' && authUser.user_metadata.name.trim()) ||
    null;

  return {
    userId: profile.id,
    oauthDisplayName: metaDisplayName ?? profile.oauth_display_name ?? profile.full_name ?? null,
    confirmedLegalName: profile.confirmed_legal_name ?? null,
    authenticatedEmail: authUser?.email ?? profile.email ?? null,
    enteredPhoneNumber: profile.phone_e164 ?? profile.entered_phone_number ?? profile.phone ?? null,
    verifiedPhoneNumber: profile.phone_verified_at
      ? (profile.phone_e164 ?? profile.verified_phone_number ?? null)
      : null,
    phoneVerificationMethod: profile.phone_verification_method ?? null,
    identityVerificationStatus: profile.identity_verification_status ?? 'unverified',
  };
}

const SERVER_ONLY_IDENTITY_FIELDS = new Set([
  'confirmed_legal_name',
  'verified_phone_number',
  'phone_verification_method',
  'phone_verified_at',
  'identity_verification_status',
  'role',
  'is_admin',
  'is_staff',
]);

/**
 * Strips any client-supplied verification or staff-role escalation fields
 * before constructing applicant profile updates.
 */
export function stripClientVerificationFlags(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!SERVER_ONLY_IDENTITY_FIELDS.has(key)) {
      sanitized[key] = value;
    }
  }
  return sanitized;
}
