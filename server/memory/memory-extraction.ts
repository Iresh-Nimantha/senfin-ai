import type { SupabaseClient } from '@supabase/supabase-js';
import { upsertValidatedMemoryCandidate } from './long-term-memory';
import { checkSensitiveTextForMemory } from './memory-policy';
import type { MemoryCandidate } from './types';

/**
 * Deterministic, fast, zero-hallucination preference & continuity extractor.
 * Identifies explicit non-sensitive user preferences without ever extracting KYC/NIC/bank/compliance facts.
 */
export function extractMemoryCandidatesFromTurn(params: {
  userMessage: string;
  conversationId: string;
  messageId?: string | null;
  detectedIntent?: string;
}): MemoryCandidate[] {
  const text = params.userMessage.trim();
  if (!text || text.length < 4) {
    return [];
  }

  // Reject any turn containing sensitive data patterns immediately
  if (!checkSensitiveTextForMemory(text).allowed) {
    return [];
  }

  const candidates: MemoryCandidate[] = [];
  const lower = text.toLowerCase();

  // Language preference expressions
  if (/\b(prefer|speak|reply|explain|answer)\b.*\bsinhala\b|\bසිංහලෙන්\b/i.test(text)) {
    candidates.push({
      memoryType: 'preferred_language',
      memoryKey: 'language',
      content: 'User prefers explanations in Sinhala.',
      sourceType: 'extracted_turn',
      sourceConversationId: params.conversationId,
      sourceMessageId: params.messageId ?? null,
      confidence: 0.9,
      ttlDays: 180,
    });
  } else if (/\b(prefer|speak|reply|explain|answer)\b.*\btamil\b|\bதமிழில்\b/i.test(text)) {
    candidates.push({
      memoryType: 'preferred_language',
      memoryKey: 'language',
      content: 'User prefers explanations in Tamil.',
      sourceType: 'extracted_turn',
      sourceConversationId: params.conversationId,
      sourceMessageId: params.messageId ?? null,
      confidence: 0.9,
      ttlDays: 180,
    });
  } else if (/\b(prefer|speak|reply|explain|answer)\b.*\benglish\b/i.test(text)) {
    candidates.push({
      memoryType: 'preferred_language',
      memoryKey: 'language',
      content: 'User prefers explanations in English.',
      sourceType: 'extracted_turn',
      sourceConversationId: params.conversationId,
      sourceMessageId: params.messageId ?? null,
      confidence: 0.85,
      ttlDays: 180,
    });
  }

  // Response style preference
  if (/\b(short|brief|concise|keep it short|bullet points)\b/i.test(lower) && /\b(prefer|answer|explain|reply|keep)\b/i.test(lower)) {
    candidates.push({
      memoryType: 'response_style',
      memoryKey: 'detail_level',
      content: 'User prefers concise, short answers.',
      sourceType: 'extracted_turn',
      sourceConversationId: params.conversationId,
      sourceMessageId: params.messageId ?? null,
      confidence: 0.82,
      ttlDays: 180,
    });
  } else if (/\b(detailed|step[- ]by[- ]step|in detail|thorough)\b/i.test(lower) && /\b(prefer|answer|explain|reply)\b/i.test(lower)) {
    candidates.push({
      memoryType: 'response_style',
      memoryKey: 'detail_level',
      content: 'User prefers detailed step-by-step explanations.',
      sourceType: 'extracted_turn',
      sourceConversationId: params.conversationId,
      sourceMessageId: params.messageId ?? null,
      confidence: 0.82,
      ttlDays: 180,
    });
  }

  // Onboarding familiarity
  if (/\b(first time|new to|beginner|never opened|never invested)\b/i.test(lower)) {
    candidates.push({
      memoryType: 'onboarding_familiarity',
      memoryKey: 'cds_experience',
      content: 'Applicant is new to CDS accounts and appreciates simple explanations.',
      sourceType: 'extracted_turn',
      sourceConversationId: params.conversationId,
      sourceMessageId: params.messageId ?? null,
      confidence: 0.78,
      ttlDays: 180,
    });
  }

  // Safe topic interests
  if (/\b(treasury|dividend|ipo|equity|share market|cse)\b/i.test(lower) && params.detectedIntent) {
    const topic = lower.includes('dividend')
      ? 'dividends'
      : lower.includes('ipo')
        ? 'ipo'
        : 'cse_equity';
    candidates.push({
      memoryType: 'topic_interest',
      memoryKey: `topic_${topic}`,
      content: `Showed interest in ${topic.replace(/_/g, ' ')} information.`,
      sourceType: 'extracted_turn',
      sourceConversationId: params.conversationId,
      sourceMessageId: params.messageId ?? null,
      confidence: 0.7,
      ttlDays: 90,
    });
  }

  return candidates.slice(0, 3);
}

/**
 * Non-blocking post-turn persistence hook for authenticated users.
 * Never throws into the chat response stream and honors opt-out, sensitivity, and suppression rules.
 */
export async function runPostTurnMemoryExtraction(params: {
  supabase: SupabaseClient | null;
  userId: string | null;
  conversationId: string;
  messageId?: string | null;
  userMessage: string;
  detectedIntent?: string;
}): Promise<{ extracted: number; persisted: number }> {
  if (!params.userId || !params.supabase) {
    return { extracted: 0, persisted: 0 };
  }

  const candidates = extractMemoryCandidatesFromTurn({
    userMessage: params.userMessage,
    conversationId: params.conversationId,
    messageId: params.messageId,
    detectedIntent: params.detectedIntent,
  });

  let persisted = 0;
  for (const candidate of candidates) {
    try {
      const outcome = await upsertValidatedMemoryCandidate({
        supabase: params.supabase,
        userId: params.userId,
        candidate,
      });
      if (outcome.status === 'ok' && (outcome.action === 'inserted' || outcome.action === 'updated')) {
        persisted += 1;
      }
    } catch {
      // Non-fatal background extraction
    }
  }

  return { extracted: candidates.length, persisted };
}
