import type { SupabaseClient } from '@supabase/supabase-js';

export interface HybridKnowledgeMatch {
  chunk_id: string;
  source_title: string;
  source_type: string;
  language: 'en' | 'si' | 'ta';
  section_ref: string | null;
  page_ref: number | null;
  content: string;
  combined_score: number;
}

export interface TypedSupabaseRpcClient {
  matchPublishedKnowledge(params: {
    queryText: string;
    queryEmbedding?: number[] | null;
    language?: 'en' | 'si' | 'ta' | null;
    limit?: number;
    signal?: AbortSignal;
  }): Promise<HybridKnowledgeMatch[]>;

  isActiveStaff(): Promise<boolean>;
}

/**
 * Server-only typed wrapper around reviewed Supabase RPC functions.
 * Does NOT grant or assume privileged execution rights.
 */
export function createTypedRpcClient(client: SupabaseClient): TypedSupabaseRpcClient {
  return {
    async matchPublishedKnowledge({ queryText, queryEmbedding = null, language = 'en', limit = 6, signal }) {
      const query = client.rpc('match_published_knowledge', {
        p_query_text: queryText,
        p_query_embedding: queryEmbedding,
        p_language: language,
        p_limit: Math.min(Math.max(limit, 1), 20),
      });
      const { data, error } = await (signal ? query.abortSignal(signal) : query);
      if (error) {
        throw new Error(`Knowledge retrieval RPC failed: ${error.message}`);
      }
      return (data ?? []) as HybridKnowledgeMatch[];
    },

    async isActiveStaff() {
      const { data, error } = await client.rpc('senfin_is_active_staff');
      if (error) {
        return false;
      }
      return Boolean(data);
    },
  };
}
