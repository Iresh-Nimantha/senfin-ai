export interface KnowledgeChunk {
  id: string;
  title: string;
  sourceType: 'cds_policy' | 'senfin_guide' | 'broker_directory' | 'faq';
  language: 'en' | 'si' | 'ta';
  content: string;
  score: number;
}

export interface UserMemoryItem {
  id: string;
  userId: string;
  key: string;
  value: string;
  verifiedByUser: boolean;
  updatedAtIso: string;
}

/**
 * Interface reserved for hybrid keyword + pgvector semantic search
 * once pgvector is enabled after database remediation.
 */
export interface HybridRagPort {
  readonly vectorSearchAvailable: boolean;
  retrieveContext(query: string, language?: 'en' | 'si' | 'ta'): Promise<KnowledgeChunk[]>;
}

/**
 * User-scoped memory boundary: must always filter strictly by authenticated user_id.
 */
export interface UserMemoryPort {
  listVerifiedMemories(userId: string): Promise<UserMemoryItem[]>;
}
