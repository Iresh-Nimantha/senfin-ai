import { redactPotentialPii } from '../../src/lib/security/sanitize';
import type { ContextBudgetAllocation } from './types';

/**
 * Conservative token estimator (~4 chars per token for English, ~2.5 chars/token for Sinhala/Tamil scripts).
 */
export function estimateTokens(text: string): number {
  if (!text) {
    return 0;
  }
  const nonAsciiCount = (text.match(/[^\x00-\x7F]/g) || []).length;
  const asciiCount = text.length - nonAsciiCount;
  return Math.ceil(asciiCount / 4 + nonAsciiCount / 2.2);
}

/**
 * Computes Phase 07 recommended prompt budget allocations:
 * - 15% System persona & safety policy (never truncated)
 * - 15% Applicant & application context
 * - 30% Recent conversation messages
 * - 10% Conversation summary
 * - 10% Long-term user memory
 * - 20% Knowledge snippets & tool results
 */
export function computeContextBudget(
  totalModelBudgetTokens = 6000,
  reservedResponseAndToolTokens = 1400,
): ContextBudgetAllocation {
  const safeTotal = Math.max(2000, totalModelBudgetTokens);
  const safeReserve = Math.min(Math.floor(safeTotal * 0.4), Math.max(400, reservedResponseAndToolTokens));
  const usable = Math.max(1200, safeTotal - safeReserve);

  return {
    totalBudgetTokens: safeTotal,
    reservedResponseTokens: safeReserve,
    usablePromptTokens: usable,
    personaTokens: Math.floor(usable * 0.15),
    applicantContextTokens: Math.floor(usable * 0.15),
    recentChatTokens: Math.floor(usable * 0.30),
    summaryTokens: Math.floor(usable * 0.10),
    longTermMemoryTokens: Math.floor(usable * 0.10),
    knowledgeAndToolsTokens: Math.floor(usable * 0.20),
  };
}

export function trimTextToTokenBudget(raw: string, maxTokens: number): string {
  const clean = redactPotentialPii(raw).trim();
  if (!clean) {
    return '';
  }
  if (estimateTokens(clean) <= maxTokens) {
    return clean;
  }
  const approxChars = Math.max(80, Math.floor(maxTokens * 3.5));
  return `${clean.slice(0, approxChars).trimEnd()}...`;
}

export function trimHistoryToTokenBudget<T extends { role: 'user' | 'assistant'; content: string }>(
  messages: ReadonlyArray<T>,
  maxTokens: number,
): T[] {
  const selected: T[] = [];
  let usedTokens = 0;

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const item = messages[i];
    const cleanContent = redactPotentialPii(item.content).slice(0, 2000);
    const tok = estimateTokens(cleanContent) + 4;
    if (usedTokens + tok > maxTokens && selected.length > 0) {
      break;
    }
    selected.unshift({ ...item, content: cleanContent });
    usedTokens += tok;
  }

  return selected;
}

export function selectLinesWithinTokenBudget(
  lines: ReadonlyArray<string>,
  maxTokens: number,
): string[] {
  const kept: string[] = [];
  let used = 0;
  for (const line of lines) {
    const clean = redactPotentialPii(line).trim();
    if (!clean) {
      continue;
    }
    const tok = estimateTokens(clean) + 2;
    if (used + tok > maxTokens) {
      break;
    }
    kept.push(clean);
    used += tok;
  }
  return kept;
}
