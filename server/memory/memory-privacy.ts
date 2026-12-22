import type { SupabaseClient } from '@supabase/supabase-js';
import { buildUserCacheKey, getCachedValue, invalidateUserCaches, setCachedValue } from './cache';
import { isSchemaPendingError, normalizeMemoryKey } from './memory-policy';
import type {
  CommunicationChannelPreference,
  ExplanationComplexityPreference,
  PersistenceResultStatus,
  ResponseStylePreference,
  UserPreferencesRecord,
} from './types';

export const DEFAULT_USER_PREFERENCES = (userId: string): UserPreferencesRecord => ({
  userId,
  personalizationEnabled: true,
  memoryExtractionEnabled: true,
  preferredLanguage: 'en',
  responseStyle: 'concise',
  explanationComplexity: 'beginner',
  communicationChannelPreference: null,
  suppressedMemoryKeys: [],
  updatedAtIso: new Date().toISOString(),
});

export const MEMORY_PRIVACY_BOUNDARY_NOTICE =
  'AI conversational memory stores only non-sensitive preferences and conversation continuity hints. It is strictly separate from your conversation history, your Google/applicant profile, and your official CDS KYC/application records. Raw NIC numbers, passports, bank account numbers, OTP codes, passwords, API keys, and compliance declarations are never stored in AI memory.';

function mapRowToPreferences(row: Record<string, unknown>): UserPreferencesRecord {
  return {
    userId: String(row.user_id ?? ''),
    personalizationEnabled: Boolean(row.personalization_enabled ?? true),
    memoryExtractionEnabled: Boolean(row.memory_extraction_enabled ?? true),
    preferredLanguage:
      row.preferred_language === 'si' || row.preferred_language === 'ta'
        ? row.preferred_language
        : 'en',
    responseStyle: row.response_style === 'detailed' ? 'detailed' : 'concise',
    explanationComplexity:
      row.explanation_complexity === 'standard' ? 'standard' : 'beginner',
    communicationChannelPreference:
      row.communication_channel_preference === 'in_app' ||
      row.communication_channel_preference === 'email' ||
      row.communication_channel_preference === 'phone'
        ? row.communication_channel_preference
        : null,
    suppressedMemoryKeys: Array.isArray(row.suppressed_memory_keys)
      ? row.suppressed_memory_keys.filter((v): v is string => typeof v === 'string')
      : [],
    updatedAtIso:
      typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

export async function loadUserPreferences(
  supabase: SupabaseClient | null,
  userId: string | null,
): Promise<{ status: PersistenceResultStatus; preferences: UserPreferencesRecord | null }> {
  if (!userId) {
    return { status: 'guest_ephemeral', preferences: null };
  }
  const cacheKey = buildUserCacheKey(userId, 'preferences');
  const cached = await getCachedValue<UserPreferencesRecord>(cacheKey);
  if (cached && cached.userId === userId) {
    return { status: 'ok', preferences: cached };
  }

  if (!supabase) {
    return { status: 'schema_pending', preferences: DEFAULT_USER_PREFERENCES(userId) };
  }

  const { data, error } = await supabase
    .from('senfin_user_preferences')
    .select(
      'user_id, personalization_enabled, memory_extraction_enabled, preferred_language, response_style, explanation_complexity, communication_channel_preference, suppressed_memory_keys, updated_at',
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isSchemaPendingError(error)) {
      return { status: 'schema_pending', preferences: DEFAULT_USER_PREFERENCES(userId) };
    }
    return { status: 'error', preferences: DEFAULT_USER_PREFERENCES(userId) };
  }

  const prefs = data
    ? mapRowToPreferences(data as Record<string, unknown>)
    : DEFAULT_USER_PREFERENCES(userId);
  await setCachedValue(userId, cacheKey, prefs);
  return { status: 'ok', preferences: prefs };
}

export interface PreferencesPatchInput {
  personalizationEnabled?: boolean;
  memoryExtractionEnabled?: boolean;
  preferredLanguage?: 'en' | 'si' | 'ta';
  responseStyle?: ResponseStylePreference;
  explanationComplexity?: ExplanationComplexityPreference;
  communicationChannelPreference?: CommunicationChannelPreference;
}

export async function updateUserPreferences(
  supabase: SupabaseClient | null,
  userId: string,
  patch: PreferencesPatchInput,
): Promise<{ status: PersistenceResultStatus; preferences: UserPreferencesRecord; message?: string }> {
  if (!supabase) {
    return {
      status: 'schema_pending',
      preferences: DEFAULT_USER_PREFERENCES(userId),
      message: 'Supabase client is unavailable.',
    };
  }

  const currentResult = await loadUserPreferences(supabase, userId);
  const base = currentResult.preferences ?? DEFAULT_USER_PREFERENCES(userId);
  const nowIso = new Date().toISOString();

  const row = {
    user_id: userId,
    personalization_enabled: patch.personalizationEnabled ?? base.personalizationEnabled,
    memory_extraction_enabled: patch.memoryExtractionEnabled ?? base.memoryExtractionEnabled,
    preferred_language: patch.preferredLanguage ?? base.preferredLanguage,
    response_style: patch.responseStyle ?? base.responseStyle,
    explanation_complexity: patch.explanationComplexity ?? base.explanationComplexity,
    communication_channel_preference:
      patch.communicationChannelPreference !== undefined
        ? patch.communicationChannelPreference
        : base.communicationChannelPreference,
    suppressed_memory_keys: base.suppressedMemoryKeys,
    updated_at: nowIso,
  };

  const { data, error } = await supabase
    .from('senfin_user_preferences')
    .upsert(row, { onConflict: 'user_id' })
    .select(
      'user_id, personalization_enabled, memory_extraction_enabled, preferred_language, response_style, explanation_complexity, communication_channel_preference, suppressed_memory_keys, updated_at',
    )
    .single();

  if (error) {
    if (isSchemaPendingError(error)) {
      return {
        status: 'schema_pending',
        preferences: mapRowToPreferences(row),
        message:
          'Persistent preferences table (senfin_user_preferences) is prepared in migration draft 0009 and not yet deployed.',
      };
    }
    return {
      status: 'error',
      preferences: base,
      message: 'Unable to persist user preferences under current database policies.',
    };
  }

  await invalidateUserCaches(userId);
  return {
    status: 'ok',
    preferences: mapRowToPreferences(data as Record<string, unknown>),
  };
}

export async function addSuppressedMemoryKeys(
  supabase: SupabaseClient | null,
  userId: string,
  keysToSuppress: ReadonlyArray<string>,
): Promise<PersistenceResultStatus> {
  if (!supabase || keysToSuppress.length === 0) {
    return 'ok';
  }
  const normalized = keysToSuppress.map((k) => normalizeMemoryKey(k)).filter(Boolean);
  if (normalized.length === 0) {
    return 'ok';
  }

  const current = await loadUserPreferences(supabase, userId);
  const existing = current.preferences?.suppressedMemoryKeys ?? [];
  const merged = Array.from(new Set([...existing, ...normalized])).slice(0, 200);

  const { error } = await supabase
    .from('senfin_user_preferences')
    .upsert(
      {
        user_id: userId,
        suppressed_memory_keys: merged,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );

  if (error) {
    return isSchemaPendingError(error) ? 'schema_pending' : 'error';
  }
  await invalidateUserCaches(userId);
  return 'ok';
}
