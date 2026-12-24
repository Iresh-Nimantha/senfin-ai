import { generateKnowledgeEmbedding } from './embeddings';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { redactPotentialPii } from '../../src/lib/security/sanitize';
import type { SourceReference } from '../agent/response-schema';
import { createTypedRpcClient } from '../supabase/rpc';

const publishedMatch = z.object({
  chunk_id: z.string().uuid(),
  source_title: z.string().trim().min(1),
  section_ref: z.string().trim().nullable(),
  page_ref: z.number().int().nullable(),
  content: z.string().trim().min(1),
  combined_score: z.number().positive(),
});

export async function searchPublishedKnowledge(client: SupabaseClient, query: string) {
  try {
    const queryText = redactPotentialPii(query);
    const embedding = await generateKnowledgeEmbedding(queryText, {signal:AbortSignal.timeout(2000)});
    const data = await createTypedRpcClient(client).matchPublishedKnowledge({
      queryText, queryEmbedding: embedding.vector,
      language: null,
      limit: 3,
      signal: AbortSignal.timeout(2200),
    });
    if (!Array.isArray(data)) return [];
    return data.flatMap((row) => {
      const match = publishedMatch.safeParse(row);
      if (!match.success) return [];
      const entry = match.data;
      const section = [entry.section_ref, entry.page_ref ? 'p. ' + entry.page_ref : null]
        .filter(Boolean)
        .join(' · ');
      const content = redactPotentialPii(entry.content).slice(0, 1200);
      const citation: SourceReference = {
        sourceId: entry.chunk_id,
        title: redactPotentialPii(entry.source_title).slice(0, 180),
        section: redactPotentialPii(section).slice(0, 160),
        publicationStatus: 'approved',
        excerpt: content.slice(0, 180),
      };
      return [{ citation, content }];
    });
  } catch {
    return [];
  }
}
