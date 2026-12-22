import type { SupabaseClient, User } from '@supabase/supabase-js';
import {
  mapProfileFromSources,
  pickActiveApplication,
  type ApplicantProfile,
  type CurrentApplicationSummary,
} from '../../src/lib/auth/types';
import { isApplicationStatusEditableByApplicant } from '../../src/lib/onboarding/stage-mapping';
import type { OnboardingApplicationRecord, ProfileRecord } from '../../src/lib/supabase/types';
import { AuthorizationError } from './session';
import { z } from 'zod';

/**
 * Strict allowlist for applicant-editable profile preferences.
 * Rejects any attempt to tamper with legal name, phone verification, email, role, or status.
 */
export const profileUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(120).optional(),
    preferredLanguage: z.enum(['en', 'si', 'ta']).optional(),
    appearancePreference: z.enum(['light', 'dark', 'system']).optional(),
    notificationEnabled: z.boolean().optional(),
  })
  .strict();

export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export async function loadCurrentApplicationRowForOwner(
  client: SupabaseClient,
  callerUserId: string,
): Promise<OnboardingApplicationRecord | null> {
  const { data, error } = await client
    .from('onboarding_applications')
    .select('*')
    .eq('user_id', callerUserId)
    .order('updated_at', { ascending: false })
    .limit(10);

  if (error || !data) {
    return null;
  }
  return pickActiveApplication(data as OnboardingApplicationRecord[]);
}

export function toCurrentApplicationSummary(
  row: OnboardingApplicationRecord | null,
): CurrentApplicationSummary | null {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    status: row.status,
    dbStage: row.current_stage ?? row.stage,
    referenceCode: row.reference_code ?? null,
    isEditable: isApplicationStatusEditableByApplicant(row.status),
    updatedAt: row.updated_at,
  };
}

export type ProfileSyncStatus = 'synced' | 'partial' | 'fallback';

/**
 * Exact authoritative public.profiles columns confirmed via live Supabase inspection.
 * There are NO email, avatar_url, or oauth_display_name columns on public.profiles.
 */
export const AUTHORITATIVE_PROFILES_SELECT =
  'id, full_name, phone_e164, phone_verified_at, preferred_language, created_at, updated_at';

function logSafeProfileWarning(
  action: string,
  error: { code?: string | null; message?: string | null } | unknown,
): void {
  const errObj = (error ?? {}) as { code?: string | null; name?: string | null };
  const code =
    typeof errObj.code === 'string'
      ? errObj.code
      : typeof errObj.name === 'string'
        ? errObj.name
        : 'UNKNOWN';
  console.warn(
    `[profile-sync] ${action} failed (code=${code}). Continuing with verified auth user identity.`,
  );
}

function extractGoogleDisplayName(authUser: User): string | null {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const fromMeta =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    null;
  if (fromMeta) {
    return fromMeta;
  }
  const googleIdentity = authUser.identities?.find((id) => id.provider === 'google');
  const idData = (googleIdentity?.identity_data ?? null) as Record<string, unknown> | null;
  if (!idData) {
    return null;
  }
  return (
    (typeof idData.full_name === 'string' && idData.full_name.trim()) ||
    (typeof idData.name === 'string' && idData.name.trim()) ||
    null
  );
}

async function tryUpsertProfileRow(
  client: SupabaseClient,
  authUser: User,
  googleDisplayName: string | null,
): Promise<{ row: ProfileRecord | null; synced: boolean }> {
  // Only insert columns that actually exist on public.profiles.
  const payload = {
    id: authUser.id,
    full_name: googleDisplayName,
    preferred_language: 'en',
  };

  const { data, error } = await client
    .from('profiles')
    .upsert(payload, { onConflict: 'id', ignoreDuplicates: true })
    .select(AUTHORITATIVE_PROFILES_SELECT)
    .maybeSingle();

  if (!error) {
    if (data) {
      return { row: data as ProfileRecord, synced: true };
    }
    // ignoreDuplicates:true returns null if row was inserted concurrently by handle_new_auth_user(); re-read it.
    const { data: reread, error: rereadError } = await client
      .from('profiles')
      .select(AUTHORITATIVE_PROFILES_SELECT)
      .eq('id', authUser.id)
      .maybeSingle();
    if (!rereadError && reread) {
      return { row: reread as ProfileRecord, synced: true };
    }
    if (rereadError) {
      logSafeProfileWarning('profile_reread', rereadError);
    }
    return { row: null, synced: false };
  }

  logSafeProfileWarning('profile_upsert', error);
  return { row: null, synced: false };
}

async function tryBackfillProfileRow(
  client: SupabaseClient,
  authUser: User,
  profileRow: ProfileRecord,
  googleDisplayName: string | null,
): Promise<{ row: ProfileRecord; status: ProfileSyncStatus }> {
  // Only backfill full_name when empty; NEVER overwrite user-saved full_name,
  // phone_e164, phone_verified_at, preferred_language, or nonexistent columns.
  if (!googleDisplayName || profileRow.full_name?.trim()) {
    return { row: profileRow, status: 'synced' };
  }

  const { data, error } = await client
    .from('profiles')
    .update({ full_name: googleDisplayName })
    .eq('id', authUser.id)
    .select(AUTHORITATIVE_PROFILES_SELECT)
    .maybeSingle();

  if (error) {
    logSafeProfileWarning('profile_backfill', error);
    return { row: profileRow, status: 'partial' };
  }

  return {
    row: (data as ProfileRecord | null) ?? { ...profileRow, full_name: googleDisplayName },
    status: 'synced',
  };
}

/**
 * Idempotent profile loader matching the live public.profiles schema and existing
 * handle_new_auth_user() trigger. Never queries nonexistent email/avatar_url columns
 * and never hides a verified auth user if a profiles query fails.
 */
export async function loadOrInitializeApplicantProfile(
  client: SupabaseClient,
  authUser: User,
): Promise<{
  profile: ApplicantProfile;
  activeApplication: OnboardingApplicationRecord | null;
  profileSyncStatus: ProfileSyncStatus;
  profileRecordFound: boolean;
}> {
  const googleDisplayName = extractGoogleDisplayName(authUser);

  let profileRow: ProfileRecord | null = null;
  let profileSyncStatus: ProfileSyncStatus = 'synced';
  let profileRecordFound = false;

  try {
    const { data: existingProfile, error: selectError } = await client
      .from('profiles')
      .select(AUTHORITATIVE_PROFILES_SELECT)
      .eq('id', authUser.id)
      .maybeSingle();

    if (selectError) {
      logSafeProfileWarning('profile_select', selectError);
      profileSyncStatus = 'fallback';
    } else {
      profileRow = (existingProfile as ProfileRecord | null) ?? null;

      if (!profileRow) {
        const upserted = await tryUpsertProfileRow(client, authUser, googleDisplayName);
        profileRow = upserted.row;
        profileRecordFound = Boolean(upserted.row);
        profileSyncStatus = upserted.row ? (upserted.synced ? 'synced' : 'partial') : 'fallback';
      } else {
        profileRecordFound = true;
      }

      if (profileRow) {
        const synced = await tryBackfillProfileRow(
          client,
          authUser,
          profileRow,
          googleDisplayName,
        );
        profileRow = synced.row;
        if (profileSyncStatus === 'synced') {
          profileSyncStatus = synced.status;
        }
      }
    }
  } catch (err) {
    logSafeProfileWarning('profile_load_exception', err);
    profileSyncStatus = 'fallback';
  }

  let activeApplication: OnboardingApplicationRecord | null = null;
  try {
    activeApplication = await loadCurrentApplicationRowForOwner(client, authUser.id);
  } catch (err) {
    logSafeProfileWarning('application_load_exception', err);
  }

  let confirmedLegalName: string | null = null;
  if (activeApplication) {
    try {
      const { data: detailsRow } = await client
        .from('application_details')
        .select('answers')
        .eq('application_id', activeApplication.id)
        .maybeSingle();

      const answers = (detailsRow as { answers?: Record<string, unknown> } | null)?.answers;
      if (answers && typeof answers.confirmed_legal_name === 'string') {
        confirmedLegalName = answers.confirmed_legal_name;
      }
    } catch (err) {
      logSafeProfileWarning('application_details_exception', err);
    }
  }

  const profile = mapProfileFromSources({
    authUser,
    profileRow,
    confirmedLegalName,
    activeApplication,
  });

  // Auth can confirm the phone before the optional profiles write completes.
  if (authUser.phone && authUser.phone_confirmed_at && Number.isFinite(Date.parse(authUser.phone_confirmed_at))) {
    profile.phoneNumber = '+' + authUser.phone.replace(/^\+/, '');
    profile.phoneVerifiedAt = authUser.phone_confirmed_at;
    profile.phoneVerified = true;
  }
  return { profile, activeApplication, profileSyncStatus, profileRecordFound };
}

/**
 * Updates only applicant-authorized fields inside profiles / auth user metadata.
 */
export async function updateApplicantProfilePreferences(
  client: SupabaseClient,
  authUser: User,
  input: ProfileUpdateInput,
): Promise<ApplicantProfile> {
  const profilePatch: Record<string, unknown> = {};
  if (typeof input.displayName === 'string') {
    profilePatch.full_name = input.displayName;
  }
  if (input.preferredLanguage) {
    profilePatch.preferred_language = input.preferredLanguage;
  }

  if (Object.keys(profilePatch).length > 0) {
    const { error } = await client
      .from('profiles')
      .update(profilePatch)
      .eq('id', authUser.id);

    if (error) {
      throw new AuthorizationError(`Unable to update profile preferences: ${error.message}`, 400);
    }
  }

  if (input.appearancePreference || typeof input.notificationEnabled === 'boolean') {
    const metaPatch: Record<string, unknown> = {};
    if (input.appearancePreference) {
      metaPatch.appearance_preference = input.appearancePreference;
    }
    if (typeof input.notificationEnabled === 'boolean') {
      metaPatch.notification_enabled = input.notificationEnabled;
    }
    await client.auth.updateUser({ data: metaPatch });
  }

  const { profile } = await loadOrInitializeApplicantProfile(client, authUser);
  return {
    ...profile,
    appearancePreference: input.appearancePreference ?? profile.appearancePreference,
  };
}
