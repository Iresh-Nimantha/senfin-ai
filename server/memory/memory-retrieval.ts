import type { SupabaseClient } from '@supabase/supabase-js';
import { estimateTokens } from './context-budget';
import { listUserMemoryItems } from './long-term-memory';
import { checkSensitiveTextForMemory, normalizeMemoryKey } from './memory-policy';
import { loadUserPreferences } from './memory-privacy';
import type { MemoryItemRecord, SafeMemoryCategory } from './types';

function scoreMemoryRelevance(item: MemoryItemRecord, queryTokens: Set<string>, nowMs: number): number {
  let score = 0;

  // Source priority
  if (item.sourceType === 'explicit_user') score += 4;
  else if (item.sourceType === 'system_preference') score += 3;
  else if (item.sourceType === 'extracted_turn') score += 2;
  else score += 1;

  // Category relevance boost
  if (item.memoryType === 'preferred_language' || item.memoryType === 'response_style') {
    score += 3;
  } else if (item.memoryType === 'onboarding_familiarity' || item.memoryType === 'pending_task_ref') {
    score += 2;
  }

  // Keyword overlap with active turn
  const hay = `${item.memoryKey} ${item.content}`.toLowerCase();
  for (const tok of queryTokens) {
    if (hay.includes(tok)) {
      score += 2.5;
    }
  }

  // Recency decay boost
  const updatedMs = Date.parse(item.updatedAtIso);
  if (!Number.isNaN(updatedMs)) {
    const ageDays = Math.max(0, (nowMs - updatedMs) / 86_400_000);
    score += Math.max(0, 2 - ageDays / 45);
  }

  return score;
}

/**
 * Pure deterministic memory ranker & budget filter (unit-testable without DB).
 */
export function selectRelevantMemories(params: {
  items: ReadonlyArray<MemoryItemRecord>;
  ownerUserId: string;
  query: string;
  suppressedMemoryKeys?: ReadonlyArray<string>;
  categories?: ReadonlyArray<SafeMemoryCategory>;
  maxTokens?: number;
  limit?: number;
  nowMs?: number;
}): MemoryItemRecord[] {
  const nowMs = params.nowMs ?? Date.now();
  const maxTokens = params.maxTokens ?? 400;
  const limit = params.limit ?? 8;
  const suppressedSet = new Set((params.suppressedMemoryKeys ?? []).map((k) => normalizeMemoryKey(k)));
  const categoryFilter = params.categories ? new Set(params.categories) : null;
  const queryTokens = new Set(
    params.query
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );

  const eligible = params.items.filter((item) => {
    if (item.userId !== params.ownerUserId) return false;
    if (!item.isActive) return false;
    if (item.expiresAtIso && Date.parse(item.expiresAtIso) <= nowMs) return false;
    if (categoryFilter && !categoryFilter.has(item.memoryType)) return false;
    const key = normalizeMemoryKey(item.memoryKey);
    if (suppressedSet.has(key) || suppressedSet.has(`${item.memoryType}:${key}`)) return false;
    if (!checkSensitiveTextForMemory(item.content).allowed) return false;
    return true;
  });

  const ranked = [...eligible]
    .map((item) => ({ item, score: scoreMemoryRelevance(item, queryTokens, nowMs) }))
    .sort((a, b) => b.score - a.score);

  const selected: MemoryItemRecord[] = [];
  let usedTokens = 0;

  for (const { item } of ranked) {
    if (selected.length >= limit) break;
    const cost = estimateTokens(`${item.memoryType}: ${item.content}`) + 4;
    if (usedTokens + cost > maxTokens && selected.length > 0) {
      break;
    }
    selected.push(item);
    usedTokens += cost;
  }

  return selected;
}

export async function retrieveAuthorizedUserMemories(params: {
  supabase: SupabaseClient | null;
  userId: string | null;
  query: string;
  categories?: SafeMemoryCategory[];
  maxTokens?: number;
  limit?: number;
}): Promise<{
  status: 'ok' | 'guest_ephemeral' | 'opt_out' | 'schema_pending' | 'error';
  memories: MemoryItemRecord[];
}> {
  if (!params.userId) {
    return { status: 'guest_ephemeral', memories: [] };
  }

  const prefResult = await loadUserPreferences(params.supabase, params.userId);
  if (prefResult.preferences && !prefResult.preferences.personalizationEnabled) {
    return { status: 'opt_out', memories: [] };
  }

  const listResult = await listUserMemoryItems({
    supabase: params.supabase,
    userId: params.userId,
    includeInactive: false,
  });

  if (listResult.status === 'schema_pending') {
    return { status: 'schema_pending', memories: [] };
  }
  if (listResult.status !== 'ok') {
    return { status: 'error', memories: [] };
  }

  const selected = selectRelevantMemories({
    items: listResult.items,
    ownerUserId: params.userId,
    query: params.query,
    suppressedMemoryKeys: prefResult.preferences?.suppressedMemoryKeys ?? [],
    categories: params.categories,
    maxTokens: params.maxTokens,
    limit: params.limit,
  });

  return { status: 'ok', memories: selected };
}
