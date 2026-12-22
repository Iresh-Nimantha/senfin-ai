import type { SupabaseClient } from '@supabase/supabase-js';
import { redactPotentialPii } from '../../src/lib/security/sanitize';
import { isSchemaPendingError, sanitizeConversationTitle } from './memory-policy';
import type {
  ConversationCategory,
  ConversationRecord,
  PersistenceResultStatus,
  StoredMessageRecord,
} from './types';

function mapConversationRow(row: Record<string, unknown>): ConversationRecord {
  const cat = row.category;
  const category: ConversationCategory =
    cat === 'onboarding' || cat === 'documents' || cat === 'broker' || cat === 'support'
      ? cat
      : 'general';
  return {
    id: String(row.id),
    userId: String(row.user_id),
    applicationId: typeof row.application_id === 'string' ? row.application_id : null,
    title: typeof row.title === 'string' ? row.title : 'New conversation',
    category,
    isArchived: Boolean(row.is_archived),
    archivedAtIso: typeof row.archived_at === 'string' ? row.archived_at : null,
    deletedAtIso: typeof row.deleted_at === 'string' ? row.deleted_at : null,
    lastMessageAtIso:
      typeof row.last_message_at === 'string'
        ? row.last_message_at
        : typeof row.created_at === 'string'
          ? row.created_at
          : new Date().toISOString(),
    createdAtIso: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    updatedAtIso: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

function mapMessageRow(row: Record<string, unknown>): StoredMessageRecord {
  const r = row.role;
  const role: 'user' | 'assistant' | 'system' =
    r === 'user' || r === 'assistant' ? r : 'system';
  return {
    id: String(row.id),
    conversationId: typeof row.conversation_id === 'string' ? row.conversation_id : null,
    role,
    content: typeof row.content === 'string' ? row.content : '',
    taskIntent: typeof row.intent === 'string' ? row.intent : undefined,
    clientMessageId: typeof row.client_message_id === 'string' ? row.client_message_id : null,
    createdAtIso: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

export async function listUserConversations(params: {
  supabase: SupabaseClient | null;
  userId: string;
  query?: string;
  archived?: 'true' | 'false' | 'all';
  category?: ConversationCategory;
  limit?: number;
  offset?: number;
}): Promise<{
  status: PersistenceResultStatus;
  conversations: ConversationRecord[];
  message?: string;
}> {
  if (!params.supabase) {
    return {
      status: 'schema_pending',
      conversations: [],
      message: 'Supabase client is unavailable.',
    };
  }

  let req = params.supabase
    .from('senfin_conversations')
    .select(
      'id, user_id, application_id, title, category, is_archived, archived_at, deleted_at, last_message_at, created_at, updated_at',
    )
    .eq('user_id', params.userId)
    .is('deleted_at', null)
    .order('last_message_at', { ascending: false });

  if (params.archived === 'true') {
    req = req.eq('is_archived', true);
  } else if (params.archived !== 'all') {
    req = req.eq('is_archived', false);
  }
  if (params.category) {
    req = req.eq('category', params.category);
  }
  if (params.query && params.query.trim()) {
    const safeLike = params.query.trim().replace(/[%_\\]/g, '').slice(0, 80);
    if (safeLike) {
      req = req.ilike('title', `%${safeLike}%`);
    }
  }

  const limit = Math.min(100, Math.max(1, params.limit ?? 30));
  const offset = Math.max(0, params.offset ?? 0);
  req = req.range(offset, offset + limit - 1);

  const { data, error } = await req;
  if (error) {
    if (isSchemaPendingError(error)) {
      return {
        status: 'schema_pending',
        conversations: [],
        message:
          'Persistent conversation tables (senfin_conversations) are prepared in migration draft 0004 and not yet deployed.',
      };
    }
    return {
      status: 'error',
      conversations: [],
      message: 'Unable to list conversations right now.',
    };
  }

  return {
    status: 'ok',
    conversations: Array.isArray(data)
      ? data.map((row) => mapConversationRow(row as Record<string, unknown>))
      : [],
  };
}

export async function createUserConversation(params: {
  supabase: SupabaseClient | null;
  userId: string;
  applicationId?: string | null;
  title?: string;
  category?: ConversationCategory;
}): Promise<{
  status: PersistenceResultStatus;
  conversation: ConversationRecord | null;
  message?: string;
}> {
  if (!params.supabase) {
    return { status: 'schema_pending', conversation: null };
  }
  const safeTitle = params.title ? sanitizeConversationTitle(params.title) : 'New conversation';
  const nowIso = new Date().toISOString();

  const { data, error } = await params.supabase
    .from('senfin_conversations')
    .insert({
      user_id: params.userId,
      application_id: params.applicationId ?? null,
      title: safeTitle,
      category: params.category ?? 'general',
      is_archived: false,
      last_message_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select(
      'id, user_id, application_id, title, category, is_archived, archived_at, deleted_at, last_message_at, created_at, updated_at',
    )
    .single();

  if (error) {
    if (isSchemaPendingError(error)) {
      return {
        status: 'schema_pending',
        conversation: null,
        message:
          'Persistent conversation table (senfin_conversations) is pending migration deployment.',
      };
    }
    return { status: 'error', conversation: null, message: 'Unable to create conversation.' };
  }

  return { status: 'ok', conversation: mapConversationRow(data as Record<string, unknown>) };
}

export async function getUserConversationById(params: {
  supabase: SupabaseClient | null;
  userId: string;
  conversationId: string;
}): Promise<{
  status: PersistenceResultStatus;
  conversation: ConversationRecord | null;
}> {
  if (!params.supabase) {
    return { status: 'schema_pending', conversation: null };
  }

  const { data, error } = await params.supabase
    .from('senfin_conversations')
    .select(
      'id, user_id, application_id, title, category, is_archived, archived_at, deleted_at, last_message_at, created_at, updated_at',
    )
    .eq('id', params.conversationId)
    .eq('user_id', params.userId)
    .is('deleted_at', null)
    .maybeSingle();

  if (error) {
    return { status: isSchemaPendingError(error) ? 'schema_pending' : 'error', conversation: null };
  }
  if (!data) {
    return { status: 'not_found', conversation: null };
  }
  return { status: 'ok', conversation: mapConversationRow(data as Record<string, unknown>) };
}

export async function updateUserConversation(params: {
  supabase: SupabaseClient | null;
  userId: string;
  conversationId: string;
  patch: {
    title?: string;
    category?: ConversationCategory;
    isArchived?: boolean;
    restore?: boolean;
  };
}): Promise<{
  status: PersistenceResultStatus;
  conversation: ConversationRecord | null;
}> {
  if (!params.supabase) {
    return { status: 'schema_pending', conversation: null };
  }

  const nowIso = new Date().toISOString();
  const updateBody: Record<string, unknown> = { updated_at: nowIso };

  if (params.patch.title !== undefined) {
    updateBody.title = sanitizeConversationTitle(params.patch.title);
  }
  if (params.patch.category !== undefined) {
    updateBody.category = params.patch.category;
  }
  if (params.patch.isArchived !== undefined) {
    updateBody.is_archived = params.patch.isArchived;
    updateBody.archived_at = params.patch.isArchived ? nowIso : null;
  }
  if (params.patch.restore) {
    updateBody.deleted_at = null;
    updateBody.is_archived = false;
    updateBody.archived_at = null;
  }

  const { data, error } = await params.supabase
    .from('senfin_conversations')
    .update(updateBody)
    .eq('id', params.conversationId)
    .eq('user_id', params.userId)
    .select(
      'id, user_id, application_id, title, category, is_archived, archived_at, deleted_at, last_message_at, created_at, updated_at',
    )
    .maybeSingle();

  if (error) {
    return { status: isSchemaPendingError(error) ? 'schema_pending' : 'error', conversation: null };
  }
  if (!data) {
    return { status: 'not_found', conversation: null };
  }
  return { status: 'ok', conversation: mapConversationRow(data as Record<string, unknown>) };
}

export async function softDeleteUserConversation(params: {
  supabase: SupabaseClient | null;
  userId: string;
  conversationId: string;
}): Promise<{ status: PersistenceResultStatus }> {
  if (!params.supabase) {
    return { status: 'schema_pending' };
  }
  const nowIso = new Date().toISOString();
  const { data, error } = await params.supabase
    .from('senfin_conversations')
    .update({ deleted_at: nowIso, updated_at: nowIso })
    .eq('id', params.conversationId)
    .eq('user_id', params.userId)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle();

  if (error) {
    return { status: isSchemaPendingError(error) ? 'schema_pending' : 'error' };
  }
  if (!data) {
    return { status: 'not_found' };
  }
  return { status: 'ok' };
}

export async function getConversationMessages(params: {
  supabase: SupabaseClient | null;
  userId: string;
  conversationId: string;
  limit?: number;
  offset?: number;
}): Promise<{
  status: PersistenceResultStatus;
  messages: StoredMessageRecord[];
}> {
  if (!params.supabase) {
    return { status: 'schema_pending', messages: [] };
  }

  // Enforce ownership on the parent conversation first when schema is available
  const convCheck = await getUserConversationById({
    supabase: params.supabase,
    userId: params.userId,
    conversationId: params.conversationId,
  });
  if (convCheck.status === 'not_found') {
    return { status: 'not_found', messages: [] };
  }
  if (convCheck.status === 'schema_pending') {
    return { status: 'schema_pending', messages: [] };
  }

  const limit = Math.min(200, Math.max(1, params.limit ?? 50));
  const offset = Math.max(0, params.offset ?? 0);

  const { data, error } = await params.supabase
    .from('assistant_messages')
    .select('id, conversation_id, role, content, intent, client_message_id, created_at')
    .eq('user_id', params.userId)
    .eq('conversation_id', params.conversationId)
    .order('created_at', { ascending: true })
    .range(offset, offset + limit - 1);

  if (error) {
    return { status: isSchemaPendingError(error) ? 'schema_pending' : 'error', messages: [] };
  }

  return {
    status: 'ok',
    messages: Array.isArray(data)
      ? data.map((row) => mapMessageRow(row as Record<string, unknown>))
      : [],
  };
}

export async function searchUserConversations(params: {
  supabase: SupabaseClient | null;
  userId: string;
  query: string;
  limit?: number;
}): Promise<{
  status: PersistenceResultStatus;
  results: Array<{ conversationId: string; title: string; snippet: string; lastMessageAtIso: string }>;
}> {
  const cleanQuery = params.query.trim().replace(/[%_\\]/g, '').slice(0, 80);
  if (!cleanQuery) {
    return { status: 'ok', results: [] };
  }

  const list = await listUserConversations({
    supabase: params.supabase,
    userId: params.userId,
    query: cleanQuery,
    archived: 'all',
    limit: params.limit ?? 8,
  });

  if (list.status !== 'ok') {
    return { status: list.status, results: [] };
  }

  return {
    status: 'ok',
    results: list.conversations.map((conv) => ({
      conversationId: conv.id,
      title: redactPotentialPii(conv.title),
      snippet: `Matched title in ${conv.category} conversation`,
      lastMessageAtIso: conv.lastMessageAtIso,
    })),
  };
}
