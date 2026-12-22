import type { UiOnboardingStageId } from '../../src/lib/validation/schemas';
import { redactPotentialPii } from '../../src/lib/security/sanitize';
import type { WorkingMemorySnapshot } from './types';

/**
 * Builds a bounded, ephemeral working-memory snapshot for the active turn.
 * Strictly excludes hidden chain-of-thought, auth tokens, OTPs, raw NICs, and internal secrets.
 */
export function buildWorkingMemorySnapshot(params: {
  requestId: string;
  conversationId: string;
  activeIntent: string;
  detectedLanguage: 'en' | 'si' | 'ta' | 'mixed';
  history: ReadonlyArray<{ role: 'user' | 'assistant'; content: string }>;
  activeUiStage: UiOnboardingStageId | null;
  referenceHint: string | null;
}): WorkingMemorySnapshot {
  const recentTopics: string[] = [];
  const slice = params.history.slice(-4);
  for (const msg of slice) {
    if (msg.role !== 'user') {
      continue;
    }
    const clean = redactPotentialPii(msg.content).replace(/\s+/g, ' ').trim();
    if (clean) {
      recentTopics.push(clean.slice(0, 90));
    }
  }

  const lastAssistant = [...slice].reverse().find((m) => m.role === 'assistant');
  const pendingClarification =
    lastAssistant && lastAssistant.content.trim().endsWith('?')
      ? redactPotentialPii(lastAssistant.content).trim().slice(-140)
      : null;

  return {
    requestId: params.requestId,
    conversationId: params.conversationId,
    activeIntent: params.activeIntent,
    detectedLanguage: params.detectedLanguage,
    recentTopics: recentTopics.slice(0, 3),
    activeUiStage: params.activeUiStage,
    pendingClarification,
    referenceTargets: params.referenceHint ? [params.referenceHint.slice(0, 160)] : [],
  };
}
