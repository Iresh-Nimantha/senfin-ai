import type { SupabaseClient } from '@supabase/supabase-js';
import { buildUserCacheKey, getCachedValue, invalidateUserCaches, setCachedValue } from './cache';
import { resolveMemoryDeduplication } from './memory-deduplication';
import {
  evaluateMemoryCandidatePolicy,
  isSchemaPendingError,
  normalizeMemoryKey,
} from './memory-policy';
import { addSuppressedMemoryKeys, loadUserPreferences } from './memory-privacy';
import type {
  MemoryCandidate,
  MemoryItemRecord,
  PersistenceResultStatus,
  SafeMemoryCategory,
} from './types';

function mapMemoryRow(row: Record<string, unknown>): MemoryItemRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    memoryType: row.memory_type as SafeMemoryCategory,
    memoryKey: String(row.memory_key),
    content: String(row.content),
    sourceReference: typeof row.source_reference === 'string' ? row.source_reference : null,
    sourceConversationId:
      typeof row.source_conversation_id === 'string' ? row.source_conversation_id : null,
    sourceMessageId: typeof row.source_message_id === 'string' ? row.source_message_id : null,
    sourceType:
      row.source_type === 'explicit_user' ||
      row.source_type === 'conversation_summary' ||
      row.source_type === 'system_preference'
        ? row.source_type
        : 'extracted_turn',
    version: typeof row.version === 'number' ? row.version : 1,
    confidence: typeof row.confidence === 'number' ? row.confidence : null,
    isActive: Boolean(row.is_active ?? true),
    expiresAtIso: typeof row.expires_at === 'string' ? row.expires_at : null,
    lastUsedAtIso: typeof row.last_used_at === 'string' ? row.last_used_at : null,
    suppressedAtIso: typeof row.suppressed_at === 'string' ? row.suppressed_at : null,
    createdAtIso: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    updatedAtIso: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

export async function listUserMemoryItems(params: {
  supabase: SupabaseClient | null;
  userId: string | null;
  category?: SafeMemoryCategory;
  includeInactive?: boolean;
}): Promise<{
  status: PersistenceResultStatus;
  items: MemoryItemRecord[];
  message?: string;
}> {
  if (!params.userId) {
    return { status: 'guest_ephemeral', items: [] };
  }

  const useCache = !params.category && !params.includeInactive;
  const cacheKey = buildUserCacheKey(params.userId, 'memory');
  if (useCache) {
    const cached = await getCachedValue<MemoryItemRecord[]>(cacheKey);
    if (cached) {
      return { status: 'ok', items: cached.filter((i) => i.userId === params.userId) };
    }
  }

  if (!params.supabase) {
    return { status: 'schema_pending', items: [] };
  }

  let req = params.supabase
    .from('senfin_memory_items')
    .select(
      'id, user_id, memory_type, memory_key, content, source_reference, source_conversation_id, source_message_id, source_type, version, confidence, is_active, expires_at, last_used_at, suppressed_at, created_at, updated_at',
    )
    .eq('user_id', params.userId)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (!params.includeInactive) {
    req = req.eq('is_active', true);
  }
  if (params.category) {
    req = req.eq('memory_type', params.category);
  }

  const { data, error } = await req;
  if (error) {
    if (isSchemaPendingError(error)) {
      return {
        status: 'schema_pending',
        items: [],
        message:
          'Persistent memory table (senfin_memory_items) is prepared in migration drafts 0004/0009 and not yet deployed.',
      };
    }
    return { status: 'error', items: [], message: 'Unable to load memory records.' };
  }

  const nowMs = Date.now();
  const mapped = (Array.isArray(data) ? data : [])
    .map((row) => mapMemoryRow(row as Record<string, unknown>))
    .filter((item) => {
      if (params.includeInactive) {
        return true;
      }
      if (!item.expiresAtIso) {
        return true;
      }
      return Date.parse(item.expiresAtIso) > nowMs;
    });

  if (useCache) {
    await setCachedValue(params.userId, cacheKey, mapped);
  }
  return { status: 'ok', items: mapped };
}

export async function upsertValidatedMemoryCandidate(params: {
  supabase: SupabaseClient | null;
  userId: string;
  candidate: MemoryCandidate;
}): Promise<{
  status: PersistenceResultStatus;
  action?: 'inserted' | 'updated' | 'skipped';
  item?: MemoryItemRecord | null;
  message?: string | null;
}> {
  const { preferences } = await loadUserPreferences(params.supabase, params.userId);
  const policy = evaluateMemoryCandidatePolicy(params.candidate, {
    personalizationEnabled: preferences?.personalizationEnabled ?? true,
    memoryExtractionEnabled: preferences?.memoryExtractionEnabled ?? true,
    suppressedMemoryKeys: preferences?.suppressedMemoryKeys ?? [],
  });

  if (!policy.allowed) {
    return {
      status:
        policy.reasonCode === 'opt_out'
          ? 'opt_out'
          : policy.reasonCode === 'suppressed'
            ? 'suppressed'
            : 'rejected_sensitive',
      action: 'skipped',
      message: policy.message,
    };
  }

  if (!params.supabase) {
    return { status: 'schema_pending', action: 'skipped', message: 'Supabase unavailable.' };
  }

  const existing = await listUserMemoryItems({
    supabase: params.supabase,
    userId: params.userId,
    includeInactive: true,
  });
  if (existing.status === 'schema_pending') {
    return {
      status: 'schema_pending',
      action: 'skipped',
      message: existing.message ?? 'Memory table is pending deployment.',
    };
  }

  const dedup = resolveMemoryDeduplication(params.candidate, existing.items);
  if (dedup.action === 'skip_duplicate' || dedup.action === 'skip_lower_priority') {
    return { status: 'ok', action: 'skipped', item: dedup.existingRecord, message: dedup.reason };
  }

  const nowIso = new Date().toISOString();
  const expiresAt =
    typeof params.candidate.ttlDays === 'number' && params.candidate.ttlDays > 0
      ? new Date(Date.now() + params.candidate.ttlDays * 86_400_000).toISOString()
      : null;

  const row = {
    user_id: params.userId,
    memory_type: params.candidate.memoryType,
    memory_key: normalizeMemoryKey(params.candidate.memoryKey),
    content: params.candidate.content.trim().slice(0, 2000),
    source_reference: params.candidate.sourceReference ?? null,
    source_conversation_id: params.candidate.sourceConversationId ?? null,
    source_message_id: params.candidate.sourceMessageId ?? null,
    source_type: params.candidate.sourceType,
    version: dedup.nextVersion,
    confidence: params.candidate.confidence ?? null,
    is_active: true,
    expires_at: expiresAt,
    suppressed_at: null,
    updated_at: nowIso,
  };

  const { data, error } = await params.supabase
    .from('senfin_memory_items')
    .upsert(row, { onConflict: 'user_id,memory_type,memory_key' })
    .select(
      'id, user_id, memory_type, memory_key, content, source_reference, source_conversation_id, source_message_id, source_type, version, confidence, is_active, expires_at, last_used_at, suppressed_at, created_at, updated_at',
    )
    .single();

  if (error) {
    return {
      status: isSchemaPendingError(error) ? 'schema_pending' : 'error',
      action: 'skipped',
      message: isSchemaPendingError(error)
        ? 'Persistent memory table is pending migration deployment.'
        : 'Unable to store memory item.',
    };
  }

  await invalidateUserCaches(params.userId);
  return {
    status: 'ok',
    action: dedup.action === 'update' ? 'updated' : 'inserted',
    item: mapMemoryRow(data as Record<string, unknown>),
  };
}

export async function updateUserMemoryItemById(params: {
  supabase: SupabaseClient | null;
  userId: string;
  memoryId: string;
  patch: { content?: string; isActive?: boolean };
}): Promise<{ status: PersistenceResultStatus; item: MemoryItemRecord | null; message?: string | null }> {
  if (!params.supabase) {
    return { status: 'schema_pending', item: null };
  }

  const updateBody: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (params.patch.content !== undefined) {
    const policy = evaluateMemoryCandidatePolicy(
      {
        memoryType: 'approved_preference',
        memoryKey: 'manual_edit',
        content: params.patch.content,
        sourceType: 'explicit_user',
      },
      {
        personalizationEnabled: true,
        memoryExtractionEnabled: true,
        suppressedMemoryKeys: [],
      },
    );
    if (!policy.allowed) {
      return { status: 'rejected_sensitive', item: null, message: policy.message };
    }
    updateBody.content = params.patch.content.trim().slice(0, 500);
    updateBody.source_type = 'explicit_user';
  }
  if (params.patch.isActive !== undefined) {
    updateBody.is_active = params.patch.isActive;
  }

  const { data, error } = await params.supabase
    .from('senfin_memory_items')
    .update(updateBody)
    .eq('id', params.memoryId)
    .eq('user_id', params.userId)
    .select(
      'id, user_id, memory_type, memory_key, content, source_reference, source_conversation_id, source_message_id, source_type, version, confidence, is_active, expires_at, last_used_at, suppressed_at, created_at, updated_at',
    )
    .maybeSingle();

  if (error) {
    return { status: isSchemaPendingError(error) ? 'schema_pending' : 'error', item: null };
  }
  if (!data) {
    return { status: 'not_found', item: null };
  }

  await invalidateUserCaches(params.userId);
  return { status: 'ok', item: mapMemoryRow(data as Record<string, unknown>) };
}

export async function deleteUserMemoryItemById(params: {
  supabase: SupabaseClient | null;
  userId: string;
  memoryId: string;
}): Promise<{ status: PersistenceResultStatus; suppressedKey?: string | null }> {
  if (!params.supabase) {
    return { status: 'schema_pending' };
  }

  const { data: existing, error: fetchErr } = await params.supabase
    .from('senfin_memory_items')
    .select('id, memory_type, memory_key')
    .eq('id', params.memoryId)
    .eq('user_id', params.userId)
    .maybeSingle();

  if (fetchErr) {
    return { status: isSchemaPendingError(fetchErr) ? 'schema_pending' : 'error' };
  }
  if (!existing) {
    return { status: 'not_found' };
  }

  const typed = existing as { id: string; memory_type: string; memory_key: string };
  const { error: delErr } = await params.supabase
    .from('senfin_memory_items')
    .delete()
    .eq('id', params.memoryId)
    .eq('user_id', params.userId);

  if (delErr) {
    return { status: isSchemaPendingError(delErr) ? 'schema_pending' : 'error' };
  }

  const suppressKey = `${typed.memory_type}:${normalizeMemoryKey(typed.memory_key)}`;
  await addSuppressedMemoryKeys(params.supabase, params.userId, [suppressKey]);
  await invalidateUserCaches(params.userId);
  return { status: 'ok', suppressedKey: suppressKey };
}

export async function clearAllOptionalMemories(params: {
  supabase: SupabaseClient | null;
  userId: string;
  suppressKeys: boolean;
}): Promise<{ status: PersistenceResultStatus; deletedCount: number }> {
  if (!params.supabase) {
    return { status: 'schema_pending', deletedCount: 0 };
  }

  const existing = await listUserMemoryItems({
    supabase: params.supabase,
    userId: params.userId,
    includeInactive: true,
  });
  if (existing.status === 'schema_pending') {
    return { status: 'schema_pending', deletedCount: 0 };
  }

  const keysToSuppress = existing.items.map(
    (item) => `${item.memoryType}:${normalizeMemoryKey(item.memoryKey)}`,
  );

  const { error } = await params.supabase
    .from('senfin_memory_items')
    .delete()
    .eq('user_id', params.userId);

  if (error) {
    return {
      status: isSchemaPendingError(error) ? 'schema_pending' : 'error',
      deletedCount: 0,
    };
  }

  if (params.suppressKeys && keysToSuppress.length > 0) {
    await addSuppressedMemoryKeys(params.supabase, params.userId, keysToSuppress);
  }
  await invalidateUserCaches(params.userId);
  return { status: 'ok', deletedCount: existing.items.length };
}
