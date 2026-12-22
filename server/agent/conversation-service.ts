import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GenerativeUiBlock } from '../../src/lib/generative-ui/schemas';
import { redactPotentialPii } from '../../src/lib/security/sanitize';
import type { PublicToolActivityEvent } from './response-schema';

/**
 * Persists authorized conversation messages into authoritative `assistant_messages` table.
 * Gracefully reports `schema_pending` if RLS or optional columns aren't deployed yet — never crashes chat.
 */
export async function persistConversationTurn(params: {
  client: SupabaseClient | null;
  userId: string | null;
  applicationId: string | null;
  conversationId: string;
  userMessage: string;
  assistantMessage: string;
  intent?: string;
  uiParts: GenerativeUiBlock[];
  toolActivities: PublicToolActivityEvent[];
}): Promise<'persisted' | 'guest_ephemeral' | 'schema_pending' | 'skipped'> {
  if (!params.client || !params.userId) {
    return 'guest_ephemeral';
  }

  try {
    const baseMs = Date.now();
    const userCreatedAtIso = new Date(baseMs).toISOString();
    const assistantCreatedAtIso = new Date(baseMs + 1).toISOString();
    const userRow = {
      id: crypto.randomUUID(),
      application_id: params.applicationId,
      user_id: params.userId,
      conversation_id: params.conversationId,
      role: 'user',
      parts: [],
      tool_references: [],
      content: redactPotentialPii(params.userMessage).slice(0, 4000),
      created_at: userCreatedAtIso,
    };

    const assistantRow = {
      id: crypto.randomUUID(),
      application_id: params.applicationId,
      user_id: params.userId,
      conversation_id: params.conversationId,
      role: 'assistant',
      intent: params.intent ?? null,
      content: redactPotentialPii(params.assistantMessage).slice(0, 8000),
      parts: params.uiParts.map((part) => ({ type: part.type })),
      tool_references: params.toolActivities.map((t) => ({
        toolName: t.toolName,
        status: t.status,
        durationMs: t.durationMs ?? null,
      })),
      created_at: assistantCreatedAtIso,
    };

    const { error } = await params.client
      .from('assistant_messages')
      .insert([userRow, assistantRow]);

    if (error) {
      console.warn('[history] Message insert failed', error.code);
      return 'schema_pending';
    }

    if (/^[0-9a-f-]{36}$/i.test(params.conversationId)) {
      await params.client
        .from('senfin_conversations')
        .update({ last_message_at: assistantCreatedAtIso, updated_at: assistantCreatedAtIso })
        .eq('id', params.conversationId)
        .eq('user_id', params.userId);
    }

    return 'persisted';
  } catch {
    return 'schema_pending';
  }
}
