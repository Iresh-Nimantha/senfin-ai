import type {
  ApplicationStatus,
  OnboardingApplicationRecord,
  ProfileRecord,
} from '@/src/lib/supabase/types';

export type AuthStatus = 'unconfigured' | 'signed_out' | 'authenticated' | 'error';
export type AuthLifecycleState = 'initializing' | 'authenticated' | 'guest' | 'recoverable_error';
export type ProfileSyncStatus = 'synced' | 'partial' | 'fallback';
export type AppearancePreference = 'light' | 'dark' | 'system';

/**
 * Logical application-level ApplicantProfile model.
 * Combines verified auth.users identity (email, emailVerified, avatarUrl, display metadata)
 * with live public.profiles fields (full_name, phone_e164, phone_verified_at, preferred_language).
 */
export interface ApplicantProfile {
  userId: string;
  displayName: string | null;
  legalName: string | null;
  email: string | null;
  emailVerified: boolean;
  avatarUrl: string | null;
  phoneNumber: string | null;
  phoneVerified: boolean;
  phoneVerifiedAt: string | null;
  preferredLanguage: 'en' | 'si' | 'ta';
  appearancePreference: AppearancePreference;
  authenticationProvider: string | null;
  applicationStatus: ApplicationStatus | null;
  currentApplicationId: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface GuestSessionInfo {
  sessionActive: boolean;
  acceptedCount: number;
  remainingMessages: number;
  limit: number;
  limitReached: boolean;
  expiresAtIso: string | null;
}

export interface AuthSessionResponse {
  status: AuthStatus;
  authenticated: boolean;
  supabaseAuthConfigured: boolean;
  oauthCallbackUrl: string;
  profile: ApplicantProfile | null;
  profileSyncStatus?: ProfileSyncStatus;
  profileRecordFound?: boolean;
  guest: GuestSessionInfo;
  configIssues: string[];
  notice: string | null;
}

export interface CurrentApplicationSummary {
  id: string;
  status: ApplicationStatus;
  dbStage: 'verify' | 'complete' | 'review';
  referenceCode: string | null;
  isEditable: boolean;
  updatedAt: string;
}

export interface ContextualSuggestion {
  id: string;
  title: string;
  prompt: string;
}

export interface ApplicantContextSummary {
  authState: AuthStatus;
  isAuthenticated: boolean;
  userId: string | null;
  displayName: string | null;
  preferredLanguage: 'en' | 'si' | 'ta';
  phoneVerificationRequired: boolean;
  phoneVerified: boolean;
  maskedPhoneNumber: string | null;
  phoneVerifiedAt: string | null;
  verificationMethod: 'supabase_phone_otp' | 'staff_assisted_whatsapp' | null;
  verificationState: string;
  nextVerificationAction:
    | 'sign_in_google'
    | 'verify_mobile_number'
    | 'proceed_to_onboarding'
    | 'none';
  hasApplication: boolean;
  applicationStatus: ApplicationStatus | null;
  currentStage: 'verify' | 'complete' | 'review' | null;
  uploadedDocumentTypes: string[];
  extractionJobStatus: 'idle' | 'queued' | 'processing' | 'completed' | 'failed';
  confirmedFieldCategories: string[];
  missingInformationCategories: string[];
  hasAssignedAdviser: boolean;
  unreadNotificationCount: number;
  allowedActions: string[];
  suggestions: ContextualSuggestion[];
}

export function computeInitials(displayName: string | null, email: string | null): string {
  const source = (displayName || email || '').trim();
  if (!source) {
    return 'U';
  }
  const parts = source
    .replace(/@.*$/, '')
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function isValidPreferredLanguage(value: unknown): value is 'en' | 'si' | 'ta' {
  return value === 'en' || value === 'si' || value === 'ta';
}

export function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface ProfileSourceUser {
  id: string;
  email?: string | null;
  phone?: string | null;
  phone_confirmed_at?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  created_at?: string | null;
  app_metadata?: { provider?: string | null; providers?: string[] };
  identities?: Array<{
    provider?: string | null;
    identity_data?: Record<string, unknown> | null;
  }>;
  user_metadata?: {
    full_name?: string | null;
    name?: string | null;
    avatar_url?: string | null;
    picture?: string | null;
    email_verified?: boolean | null;
    display_name?: string | null;
    appearance_preference?: string | null;
  };
}

/**
 * Pure mapper preserving strict separation between Google display metadata
 * and verified KYC fields (legal name, phone verification timestamp).
 */
export function mapProfileFromSources(params: {
  authUser: ProfileSourceUser;
  profileRow: ProfileRecord | null;
  confirmedLegalName: string | null;
  activeApplication: OnboardingApplicationRecord | null;
  appearancePreference?: AppearancePreference;
}): ApplicantProfile {
  const { authUser, profileRow, confirmedLegalName, activeApplication } = params;
  const meta = authUser.user_metadata ?? {};

  const googleDisplayName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    null;

  const displayName =
    (profileRow?.full_name && profileRow.full_name.trim()) || googleDisplayName || null;

  const authConfirmed = !!authUser.phone && !!authUser.phone_confirmed_at && Number.isFinite(Date.parse(authUser.phone_confirmed_at));
  const phoneVerifiedAt = authConfirmed ? authUser.phone_confirmed_at! : null;
  const preferredLanguage = isValidPreferredLanguage(profileRow?.preferred_language)
    ? profileRow.preferred_language
    : 'en';

  const appearanceFromMeta = meta.appearance_preference;
  const appearancePreference: AppearancePreference =
    params.appearancePreference ??
    (appearanceFromMeta === 'light' || appearanceFromMeta === 'dark' || appearanceFromMeta === 'system'
      ? appearanceFromMeta
      : 'system');

  const provider =
    (typeof authUser.app_metadata?.provider === 'string' && authUser.app_metadata.provider) ||
    null;

  const googleIdentity = authUser.identities?.find((id) => id.provider === 'google');
  const identityData = googleIdentity?.identity_data ?? null;
  const rawAvatar =
    meta.avatar_url ??
    meta.picture ??
    (identityData && typeof identityData.avatar_url === 'string'
      ? identityData.avatar_url
      : null) ??
    (identityData && typeof identityData.picture === 'string'
      ? identityData.picture
      : null);

  // Trust only authoritative Supabase Auth confirmation timestamps — never client-editable user_metadata.
  const emailVerified = Boolean(
    authUser.email &&
      typeof authUser.email_confirmed_at === 'string' && Number.isFinite(Date.parse(authUser.email_confirmed_at)),
  );

  return {
    userId: authUser.id,
    displayName,
    // NEVER treat Google display name as confirmed legal name
    legalName: confirmedLegalName && confirmedLegalName.trim() ? confirmedLegalName.trim() : null,
    email: authUser.email ?? null,
    emailVerified,
    avatarUrl: sanitizeAvatarUrl(rawAvatar),
    phoneNumber: authConfirmed ? '+' + authUser.phone!.replace(/^\+/, '') : profileRow?.phone_e164 ?? profileRow?.phone ?? null,
    // NEVER mark phone verified without authoritative phone_verified_at timestamp
    phoneVerified: Boolean(phoneVerifiedAt),
    phoneVerifiedAt,
    preferredLanguage,
    appearancePreference,
    authenticationProvider: provider,
    applicationStatus: activeApplication?.status ?? null,
    currentApplicationId: activeApplication?.id ?? null,
    createdAt: profileRow?.created_at ?? authUser.created_at ?? null,
    updatedAt: profileRow?.updated_at ?? null,
  };
}

const ACTIVE_PRIORITY: Record<ApplicationStatus, number> = {
  in_progress: 1,
  ready_for_review: 2,
  draft: 3,
  under_review: 4,
  submitted: 5,
  approved: 6,
  rejected: 7,
  withdrawn: 8,
};

/**
 * Selects the authoritative application for an authenticated applicant.
 * Never creates duplicates, never restarts submitted apps, and never auto-reopens
 * approved, rejected, or withdrawn applications.
 */
export function pickActiveApplication(
  applications: OnboardingApplicationRecord[],
): OnboardingApplicationRecord | null {
  if (!applications.length) {
    return null;
  }
  const sorted = [...applications].sort((a, b) => {
    const rankDiff = (ACTIVE_PRIORITY[a.status] ?? 99) - (ACTIVE_PRIORITY[b.status] ?? 99);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    return Date.parse(b.updated_at || '') - Date.parse(a.updated_at || '');
  });
  return sorted[0] ?? null;
}

export function deriveAuthLifecycleState(params: {
  isLoading: boolean;
  isError: boolean;
  session: AuthSessionResponse | null | undefined;
}): AuthLifecycleState {
  const { isLoading, isError, session } = params;
  if (isLoading && !session) {
    return 'initializing';
  }
  if (session?.authenticated && session.profile) {
    return 'authenticated';
  }
  if (isError || session?.status === 'error') {
    return 'recoverable_error';
  }
  return 'guest';
}

/**
 * Kept strictly for isolated UI Gallery preview fixtures (Settings -> UI gallery).
 * NEVER used as normal authenticated or guest user state in the main application.
 */
export const SYNTHETIC_PREVIEW_PROFILE = {
  id: 'synthetic-gallery-fixture',
  displayName: 'Sample Preview Fixture',
  initials: 'SF',
  emailLabel: 'Synthetic fixture for component gallery only',
  preferredLanguage: 'en' as const,
  roleLabel: 'Isolated UI gallery fixture',
  isSyntheticPreview: true,
};
