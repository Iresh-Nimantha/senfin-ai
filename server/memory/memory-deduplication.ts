import { normalizeMemoryKey } from './memory-policy';
import type { MemoryCandidate, MemoryItemRecord, MemorySourceType } from './types';

export type DeduplicationAction = 'insert' | 'update' | 'skip_duplicate' | 'skip_lower_priority';

export interface DeduplicationDecision {
  action: DeduplicationAction;
  existingRecord: MemoryItemRecord | null;
  nextVersion: number;
  reason: string;
}

const SOURCE_PRIORITY: Record<MemorySourceType, number> = {
  explicit_user: 4,
  system_preference: 3,
  extracted_turn: 2,
  conversation_summary: 1,
};

export function normalizeMemoryContent(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenJaccardSimilarity(a: string, b: string): number {
  const tokensA = new Set(a.split(' ').filter((w) => w.length > 1));
  const tokensB = new Set(b.split(' ').filter((w) => w.length > 1));
  if (tokensA.size === 0 || tokensB.size === 0) {
    return a === b ? 1 : 0;
  }
  let intersection = 0;
  for (const tok of tokensA) {
    if (tokensB.has(tok)) {
      intersection += 1;
    }
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Decides whether a validated MemoryCandidate should insert, update/supersede,
 * or be skipped as duplicate/lower-priority against the user's active memories.
 */
export function resolveMemoryDeduplication(
  candidate: MemoryCandidate,
  existingItems: ReadonlyArray<MemoryItemRecord>,
): DeduplicationDecision {
  const normKey = normalizeMemoryKey(candidate.memoryKey);
  const normContent = normalizeMemoryContent(candidate.content);

  // 1. Exact category + key match
  const exactKeyMatch = existingItems.find(
    (item) =>
      item.memoryType === candidate.memoryType &&
      normalizeMemoryKey(item.memoryKey) === normKey,
  );

  if (exactKeyMatch) {
    const existingNorm = normalizeMemoryContent(exactKeyMatch.content);
    if (existingNorm === normContent && exactKeyMatch.isActive) {
      return {
        action: 'skip_duplicate',
        existingRecord: exactKeyMatch,
        nextVersion: exactKeyMatch.version,
        reason: 'Identical memory content already exists.',
      };
    }

    const incomingPriority = SOURCE_PRIORITY[candidate.sourceType] ?? 1;
    const existingPriority = SOURCE_PRIORITY[exactKeyMatch.sourceType] ?? 1;

    // Explicit user preference always overrides inferred data; inferred data never overwrites explicit preference.
    if (existingPriority > incomingPriority && exactKeyMatch.isActive) {
      return {
        action: 'skip_lower_priority',
        existingRecord: exactKeyMatch,
        nextVersion: exactKeyMatch.version,
        reason: 'Existing explicit preference takes precedence over lower-priority inferred memory.',
      };
    }

    return {
      action: 'update',
      existingRecord: exactKeyMatch,
      nextVersion: exactKeyMatch.version + 1,
      reason: 'Contradictory or updated value supersedes previous version.',
    };
  }

  // 2. Semantic near-duplicate check within the same category
  for (const item of existingItems) {
    if (!item.isActive || item.memoryType !== candidate.memoryType) {
      continue;
    }
    const existingNorm = normalizeMemoryContent(item.content);
    if (existingNorm === normContent || tokenJaccardSimilarity(existingNorm, normContent) >= 0.85) {
      return {
        action: 'skip_duplicate',
        existingRecord: item,
        nextVersion: item.version,
        reason: 'Normalized content matches an existing active memory item.',
      };
    }
  }

  return {
    action: 'insert',
    existingRecord: null,
    nextVersion: 1,
    reason: 'New unique memory item.',
  };
}
