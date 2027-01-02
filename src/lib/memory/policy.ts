/**
 * Guardrails for persistent conversational memory (senfin_memory_items).
 * Authoritative KYC/application details live in onboarding tables — NEVER in memory.
 */
const PROHIBITED_MEMORY_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'Sri Lankan NIC (old format)', pattern: /\b\d{9}[vVxX]\b/ },
  { label: 'Sri Lankan NIC (new 12-digit format)', pattern: /\b(19|20)\d{10}\b/ },
  { label: 'Bank account or card-like sequence', pattern: /\b\d{10,16}\b/ },
  { label: 'One-time password (OTP) reference', pattern: /\botp\s*[:=-]?\s*\d{4,8}\b/i },
  { label: 'Base64 image or data URL', pattern: /data:image\/[a-z+]+;base64,/i },
];

export interface MemorySafetyCheck {
  allowed: boolean;
  reason: string | null;
}

export function validateMemoryContent(rawContent: string): MemorySafetyCheck {
  const content = rawContent.trim();
  if (!content) {
    return { allowed: false, reason: 'Memory content cannot be empty.' };
  }
  if (content.length > 2000) {
    return { allowed: false, reason: 'Memory content exceeds 2,000 characters.' };
  }
  for (const rule of PROHIBITED_MEMORY_PATTERNS) {
    if (rule.pattern.test(content)) {
      return {
        allowed: false,
        reason: `Refused to store potential sensitive data (${rule.label}) in conversational memory.`,
      };
    }
  }
  return { allowed: true, reason: null };
}
