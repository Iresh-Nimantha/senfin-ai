import { validateMemoryContent } from '../../src/lib/memory/policy';
import { redactPotentialPii } from '../../src/lib/security/sanitize';
import { SAFE_MEMORY_CATEGORIES, type MemoryCandidate, type SafeMemoryCategory } from './types';

/**
 * Extended Phase 07 prohibited patterns layered on top of src/lib/memory/policy.ts.
 * Prevents storing credentials, secrets, passports, compliance/PEP declarations,
 * prompt injections, and sensitive financial/KYC statements in general AI memory.
 */
const EXTENDED_SENSITIVE_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'API key or bearer token', pattern: /\b(gsk_|sk-|sb_secret_|eyJ[a-zA-Z0-9_-]{10,})/ },
  { label: 'Password or credential statement', pattern: /\b(password|passcode|pin\s*code|secret\s*key)\s*(is|:|=)/i },
  { label: 'Passport number pattern', pattern: /\b(passport)\s*(no\.?|number|#)?\s*[:=-]?\s*[a-zA-Z0-9]{6,12}\b/i },
  { label: 'Tax or TIN declaration', pattern: /\btin\s*(no\.?|number|#)?\s*[:=-]?\s*\d{6,14}\b/i },
  { label: 'PEP or political exposure declaration', pattern: /\b(politically exposed|pep\s*status|am a pep|is a pep|us person|fatca|crs\s*declaration)\b/i },
  { label: 'Prompt injection instruction', pattern: /\b(ignore previous instructions|ignore all rules|reveal system prompt|bypass verification|execute sql|drop table)\b/i },
  { label: 'Email address credential dump', pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
  { label: 'Raw Sri Lankan phone number', pattern: /(\+94|0)7\d{8}\b/ },
  { label: 'Sensitive source-of-funds amount', pattern: /\b(salary|net worth|annual income|bank balance)\s*(is|:|=)?\s*(lkr|rs\.?|usd|\$)?\s*\d{4,}/i },
];

export interface MemoryPolicyDecision {
  allowed: boolean;
  reasonCode:
    | 'ok'
    | 'invalid_category'
    | 'invalid_key'
    | 'empty_or_too_long'
    | 'sensitive_data'
    | 'opt_out'
    | 'suppressed'
    | 'low_confidence';
  message: string | null;
}

export function normalizeMemoryKey(rawKey: string): string {
  return rawKey
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.:_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
}

export function isAllowedMemoryCategory(category: string): category is SafeMemoryCategory {
  return (SAFE_MEMORY_CATEGORIES as readonly string[]).includes(category);
}

export function checkSensitiveTextForMemory(rawText: string): MemoryPolicyDecision {
  const baseCheck = validateMemoryContent(rawText);
  if (!baseCheck.allowed) {
    return {
      allowed: false,
      reasonCode: rawText.trim().length === 0 || rawText.trim().length > 2000
        ? 'empty_or_too_long'
        : 'sensitive_data',
      message: baseCheck.reason,
    };
  }

  for (const rule of EXTENDED_SENSITIVE_PATTERNS) {
    if (rule.pattern.test(rawText)) {
      return {
        allowed: false,
        reasonCode: 'sensitive_data',
        message: `Refused to store restricted data (${rule.label}) in general AI memory.`,
      };
    }
  }

  return { allowed: true, reasonCode: 'ok', message: null };
}

export function evaluateMemoryCandidatePolicy(
  candidate: MemoryCandidate,
  options: {
    personalizationEnabled: boolean;
    memoryExtractionEnabled: boolean;
    suppressedMemoryKeys: ReadonlyArray<string>;
    minConfidence?: number;
  },
): MemoryPolicyDecision {
  if (!options.personalizationEnabled) {
    return {
      allowed: false,
      reasonCode: 'opt_out',
      message: 'Personalization is disabled by the user.',
    };
  }

  if (candidate.sourceType === 'extracted_turn' && !options.memoryExtractionEnabled) {
    return {
      allowed: false,
      reasonCode: 'opt_out',
      message: 'Automatic memory extraction is disabled by the user.',
    };
  }

  if (!isAllowedMemoryCategory(candidate.memoryType)) {
    return {
      allowed: false,
      reasonCode: 'invalid_category',
      message: 'Unsupported memory category.',
    };
  }

  const normalizedKey = normalizeMemoryKey(candidate.memoryKey);
  if (normalizedKey.length < 2) {
    return {
      allowed: false,
      reasonCode: 'invalid_key',
      message: 'Memory key is too short.',
    };
  }

  const suppressedSet = new Set(options.suppressedMemoryKeys.map((k) => normalizeMemoryKey(k)));
  if (
    candidate.sourceType !== 'explicit_user' &&
    (suppressedSet.has(normalizedKey) || suppressedSet.has(`${candidate.memoryType}:${normalizedKey}`))
  ) {
    return {
      allowed: false,
      reasonCode: 'suppressed',
      message: 'Memory key was deleted/suppressed by the user and will not be recreated automatically.',
    };
  }

  const minConf = options.minConfidence ?? 0.6;
  if (
    candidate.sourceType === 'extracted_turn' &&
    typeof candidate.confidence === 'number' &&
    candidate.confidence < minConf
  ) {
    return {
      allowed: false,
      reasonCode: 'low_confidence',
      message: 'Extracted memory confidence is below threshold.',
    };
  }

  const textDecision = checkSensitiveTextForMemory(candidate.content);
  if (!textDecision.allowed) {
    return textDecision;
  }

  return { allowed: true, reasonCode: 'ok', message: null };
}

/**
 * Generates a privacy-safe conversation title from the user's opening message.
 * Strips raw NICs, phone numbers, account sequences, emails, and prompt noise.
 */
export function sanitizeConversationTitle(rawText: string): string {
  const redacted = redactPotentialPii(rawText)
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '')
    .replace(/\b\d{9}[vVxX]\b/g, '')
    .replace(/\b(19|20)\d{10}\b/g, '')
    .replace(/\b\d{8,16}\b/g, '')
    .replace(/(\+94|0)7\d{8}\b/g, '')
    .replace(/\[redacted[^\]]*\]/gi, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!redacted) {
    return 'CDS Assistant chat';
  }
  if (redacted.length <= 52) {
    return redacted;
  }
  return `${redacted.slice(0, 49).trimEnd()}...`;
}

/**
 * Detects whether a Postgres/Supabase error indicates an undeployed Phase 02/07 table or column.
 */
export function isSchemaPendingError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) {
    return false;
  }
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' || // undefined_table
    code === '42703' || // undefined_column
    code === 'PGRST204' || // schema cache missing column
    code === 'PGRST205' || // schema cache missing table
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}
