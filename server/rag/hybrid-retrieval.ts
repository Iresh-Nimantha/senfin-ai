import type { KnowledgeChunkRecord, KnowledgeLanguage, KnowledgeSourceType } from './chunker';

export interface HybridRetrievalOptions {
  language?: KnowledgeLanguage | 'all';
  sourceTypes?: KnowledgeSourceType[];
  versionLabel?: string;
  limit?: number;
  semanticWeight?: number;
  keywordWeight?: number;
  queryEmbedding?: number[] | null;
}

export interface HybridRetrievalResult {
  chunkId: string;
  sourceKey: string;
  title: string;
  sourceType: KnowledgeSourceType;
  language: KnowledgeLanguage;
  versionLabel: string;
  sectionRef: string;
  pageRef: number | null;
  content: string;
  semanticScore: number;
  keywordScore: number;
  combinedScore: number;
  citation: {
    label: string;
    sourceKey: string;
    versionLabel: string;
    sectionRef: string;
    pageRef: number | null;
    language: KnowledgeLanguage;
    publicationStatus: 'published';
  };
}

/**
 * Unicode-aware tokenizer preserving English, Sinhala (\u0D80-\u0DFF), and Tamil (\u0B80-\u0BFF).
 */
export function tokenizeMultilingual(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}\u0D80-\u0DFF\u0B80-\u0BFF]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : Math.max(0, Math.min(1, dot / denom));
}

function keywordOverlapScore(queryTokens: string[], contentTokens: string[]): number {
  if (queryTokens.length === 0 || contentTokens.length === 0) return 0;
  const freq = new Map<string, number>();
  for (const tok of contentTokens) {
    freq.set(tok, (freq.get(tok) ?? 0) + 1);
  }
  let matched = 0;
  let weightedHits = 0;
  const uniqueQuery = new Set(queryTokens);
  for (const q of uniqueQuery) {
    const count = freq.get(q) ?? 0;
    if (count > 0) {
      matched += 1;
      weightedHits += count / (count + 1.2);
    }
  }
  const coverage = matched / uniqueQuery.size;
  const density = weightedHits / uniqueQuery.size;
  return Math.min(1, coverage * 0.65 + density * 0.35);
}

/**
 * Retrieves strictly published knowledge chunks using weighted hybrid (semantic + multilingual keyword) scoring.
 */
export function retrieveHybridKnowledge(
  chunks: KnowledgeChunkRecord[],
  query: string,
  options?: HybridRetrievalOptions,
): HybridRetrievalResult[] {
  const limit = Math.min(Math.max(1, options?.limit ?? 6), 20);
  const semanticWeight = options?.semanticWeight ?? 0.7;
  const keywordWeight = options?.keywordWeight ?? 0.3;
  const queryTokens = tokenizeMultilingual(query);
  const queryEmbedding = options?.queryEmbedding ?? null;

  const eligible = chunks.filter((c) => {
    // Hard invariant: never retrieve unpublished, draft, superseded, or rejected chunks.
    if (c.approvalStatus !== 'published') return false;
    if (options?.language && options.language !== 'all' && c.language !== options.language) {
      return false;
    }
    if (options?.sourceTypes && options.sourceTypes.length > 0 && !options.sourceTypes.includes(c.sourceType)) {
      return false;
    }
    if (options?.versionLabel && c.versionLabel !== options.versionLabel) {
      return false;
    }
    return true;
  });

  const scored: HybridRetrievalResult[] = eligible.map((chunk) => {
    const contentTokens = tokenizeMultilingual(`${chunk.title} ${chunk.sectionRef} ${chunk.content}`);
    const keywordScore = keywordOverlapScore(queryTokens, contentTokens);
    const hasVectors =
      queryEmbedding !== null &&
      Array.isArray(chunk.embedding) &&
      chunk.embedding.length === queryEmbedding.length;
    const semanticScore = hasVectors ? cosineSimilarity(queryEmbedding!, chunk.embedding!) : 0;
    const combinedScore = hasVectors
      ? semanticScore * semanticWeight + keywordScore * keywordWeight
      : keywordScore;

    return {
      chunkId: chunk.id,
      sourceKey: chunk.sourceKey,
      title: chunk.title,
      sourceType: chunk.sourceType,
      language: chunk.language,
      versionLabel: chunk.versionLabel,
      sectionRef: chunk.sectionRef,
      pageRef: chunk.pageRef,
      content: chunk.content,
      semanticScore: Number(semanticScore.toFixed(4)),
      keywordScore: Number(keywordScore.toFixed(4)),
      combinedScore: Number(combinedScore.toFixed(4)),
      citation: {
        label: `${chunk.title} (${chunk.versionLabel}, ${chunk.sectionRef})`,
        sourceKey: chunk.sourceKey,
        versionLabel: chunk.versionLabel,
        sectionRef: chunk.sectionRef,
        pageRef: chunk.pageRef,
        language: chunk.language,
        publicationStatus: 'published',
      },
    };
  });

  return scored
    .filter((r) => r.combinedScore > 0)
    .sort((a, b) => b.combinedScore - a.combinedScore || a.chunkId.localeCompare(b.chunkId))
    .slice(0, limit);
}
