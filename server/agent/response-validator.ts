import { parseGenerativeUiBlock, type GenerativeUiBlock } from '../../src/lib/generative-ui/schemas';
import { redactPotentialPii } from '../../src/lib/security/sanitize';
import type { SuggestedQuestion } from './response-schema';

/**
 * Strips hidden reasoning blocks (<think>...</think>), unsafe raw HTML/script tags,
 * and redacts accidental secret/PII leakage before sending model text to the browser.
 */
export function sanitizeAssistantText(raw: string): string {
  const withoutThinking = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\bon\w+\s*=\s*["'][^"']*["']/gi, '')
    .trim();

  // Never echo Groq/Supabase secret patterns if somehow referenced
  const withoutSecrets = withoutThinking
    .replace(/gsk_[a-zA-Z0-9]{12,}/g, '[REDACTED_KEY]')
    .replace(/eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{10,}/g, '[REDACTED_TOKEN]');

  // Only the verified draft mutation path can acknowledge an application write.
  if (/\b(?:i|we)(?:['’]ve| have)? (?:successfully )?(?:saved|changed|updated|corrected|removed|deleted|recorded|confirmed|submitted)\b|\b(?:your |the )?(?:application|details|information|answer|changes?|draft|occupation|employer|address|account|name|date of birth) (?:has been |have been |is |was |were )?(?:successfully )?(?:updated|saved|changed|corrected|recorded|submitted|confirmed)\b/i.test(withoutSecrets)) {
    return 'Check the latest saved answers in your application. Review and confirm any pending changes there.';
  }
  return redactPotentialPii(withoutSecrets);
}

/**
 * Validates every structured UI block against the strict Phase 03 Zod allowlist.
 * Unknown types or malformed props are dropped silently rather than crashing or injecting HTML.
 */
export function validateUiParts(rawParts: unknown[]): GenerativeUiBlock[] {
  const valid: GenerativeUiBlock[] = [];
  for (const part of rawParts) {
    const parsed = parseGenerativeUiBlock(part);
    if (parsed) {
      valid.push(parsed);
    }
  }
  return valid;
}

/**
 * Ensures follow-up suggestions respect actual allowed actions and avoid suggesting completed tasks.
 */
export function filterSuggestionsByAllowedActions(
  candidates: SuggestedQuestion[],
  allowedActions: string[],
  phoneVerified: boolean,
  hasApplication: boolean,
): SuggestedQuestion[] {
  return candidates
    .filter((item) => {
      const lower = item.title.toLowerCase();
      if (phoneVerified && lower.includes('verify my mobile')) {
        return false;
      }
      if (!phoneVerified && lower.includes('upload')) {
        return false;
      }
      if (hasApplication && lower.includes('start my cds')) {
        return false;
      }
      if (lower.includes('upload') && !allowedActions.includes('upload_documents')) {
        return false;
      }
      return true;
    })
    .slice(0, 4);
}
