/**
 * Natural-Language Profile Interpreter — Phase 19
 *
 * Extracts ONLY explicit, low-risk candidate facts shared naturally by an applicant
 * during conversation (occupation, employment sector, current town, source of funds,
 * investment objective) and classifies every field under the 8 authoritative states.
 *
 * COMPLIANCE & SAFETY BOUNDARIES:
 * - Strictly REFUSES to infer or auto-fill sensitive regulatory declarations:
 *   PEP status, FATCA status, tax residency, TIN, monthly income, or legal consent.
 * - Extracted conversational statements are always marked `suggested` (never
 *   `applicant_confirmed` or `verified`) until the applicant explicitly confirms them.
 * - Zero fabricated or mock fallback values.
 */

export type FieldKnowledgeState =
  | 'verified'
  | 'extracted'
  | 'derived'
  | 'suggested'
  | 'applicant_confirmed'
  | 'missing'
  | 'conflicting'
  | 'requires_staff_review';

export type SafeConversationalField =
  | 'occupation'
  | 'employmentSector'
  | 'currentTown'
  | 'sourceOfFunds'
  | 'investmentObjective';

export type RestrictedDeclarationField =
  | 'pepStatus'
  | 'fatcaStatus'
  | 'taxResidency'
  | 'tin'
  | 'monthlyIncome'
  | 'legalConsent';

export const RESTRICTED_DECLARATION_FIELDS: readonly RestrictedDeclarationField[] = [
  'pepStatus',
  'fatcaStatus',
  'taxResidency',
  'tin',
  'monthlyIncome',
  'legalConsent',
] as const;

export interface ExtractedFieldCandidate {
  field: SafeConversationalField;
  value: string;
  state: 'suggested';
  source: 'conversation_explicit_statement';
  requiresConfirmation: true;
}

export interface RestrictedDeclarationNotice {
  field: RestrictedDeclarationField;
  state: 'missing';
  requiresExplicitDeclaration: true;
  promptReason: string;
}

export interface ConversationalExtractionResult {
  candidates: ExtractedFieldCandidate[];
  /** Restricted fields that MUST always be declared explicitly by the applicant. */
  restrictedNeverInferred: RestrictedDeclarationNotice[];
  /** True if the message mentioned regulated topics (PEP/FATCA/tax/income/consent) requiring explicit UI confirmation. */
  mentionedRestrictedDeclaration: boolean;
}

function cleanPhrase(raw: string): string {
  return raw
    .replace(/[.!?,;:\r\n]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

const OCCUPATION_PATTERNS: RegExp[] = [
  /\bi(?:'m| am)\s+(?:a|an)\s+([a-z][a-z\s/-]{2,45}?)(?=\s+(?:in|at|from|living|based|working|and|,|\.)|$)/i,
  /\bi\s+work\s+as\s+(?:a|an)\s+([a-z][a-z\s/-]{2,45}?)(?=\s+(?:in|at|from|living|based|and|,|\.)|$)/i,
  /\bmy\s+(?:job|occupation|profession)\s+is\s+([a-z][a-z\s/-]{2,45}?)(?=\s+(?:in|at|from|and|,|\.)|$)/i,
];

const SECTOR_RULES: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(?:it|software|tech|technology)\s+(?:company|sector|industry|firm)\b/i, label: 'Information Technology' },
  { pattern: /\b(?:bank|banking|finance|financial\s+services?)\b/i, label: 'Banking & Finance' },
  { pattern: /\b(?:government|public\s+sector|ministry|state\s+sector)\b/i, label: 'Government / Public Sector' },
  { pattern: /\b(?:private\s+sector|corporate)\b/i, label: 'Private Sector' },
  { pattern: /\b(?:self[- ]employed|freelanc(?:er|ing)|own\s+business|business\s+owner)\b/i, label: 'Self-Employed / Business' },
  { pattern: /\b(?:hospital|healthcare|medical|clinic)\b/i, label: 'Healthcare' },
  { pattern: /\b(?:university|school|education|teaching|lecturer)\b/i, label: 'Education' },
];

const TOWN_PATTERNS: RegExp[] = [
  /\bi\s+(?:currently\s+)?live\s+in\s+([A-Z][a-zA-Z\s'-]{2,32}?)(?=\s+(?:and|now|currently|with|for|,|\.)|$)/i,
  /\bi(?:'m| am)\s+(?:currently\s+)?based\s+in\s+([A-Z][a-zA-Z\s'-]{2,32}?)(?=\s+(?:and|now|currently|with|for|,|\.)|$)/i,
];

const SOURCE_OF_FUNDS_RULES: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(?:monthly\s+)?salary\b|\bemployment\s+income\b/i, label: 'Salary / Employment Income' },
  { pattern: /\bbusiness\s+(?:income|profits?|revenue)\b/i, label: 'Business Income' },
  { pattern: /\bpersonal\s+savings?\b|\bmy\s+savings?\b/i, label: 'Personal Savings' },
  { pattern: /\binheritance\b/i, label: 'Inheritance' },
  { pattern: /\bfamily\s+support\b|\bremittances?\b/i, label: 'Family Support / Remittances' },
];

const OBJECTIVE_RULES: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\blong[- ]term\s+(?:invest(?:ing|ment)?|growth|wealth)\b/i, label: 'Long-term wealth growth' },
  { pattern: /\bdividends?\b|\bregular\s+income\b/i, label: 'Dividend / regular income' },
  { pattern: /\bshort[- ]term\s+trading\b|\bactive\s+trading\b/i, label: 'Active / short-term trading' },
  { pattern: /\bretirement\b/i, label: 'Retirement planning' },
  { pattern: /\bdiversif(?:y|ication)\b/i, label: 'Portfolio diversification' },
];

const RESTRICTED_MENTION_PATTERN =
  /\b(?:pep|politically\s+exposed|fatca|us\s+person|tax\s+residen\w*|tin\b|income|salary\s+is|earn\s+(?:lkr|rs|usd)|consent|agree\s+to\s+terms)\b/i;

const RESTRICTED_REASON: Record<RestrictedDeclarationField, string> = {
  pepStatus: 'Politically Exposed Person status must be declared explicitly.',
  fatcaStatus: 'US / FATCA status must be declared explicitly.',
  taxResidency: 'Tax residency must be declared explicitly.',
  tin: 'Taxpayer Identification Number (TIN) must be entered explicitly if applicable.',
  monthlyIncome: 'Income band must be selected explicitly rather than inferred.',
  legalConsent: 'Legal agreements require explicit checkbox acceptance before submission.',
};

// Reject generic non-occupation words captured after "I am a ..."
const IGNORED_OCCUPATION_WORDS = new Set([
  'beginner',
  'student',
  'new',
  'customer',
  'user',
  'citizen',
  'resident',
  'sri lankan',
  'applicant',
  'investor',
  'person',
]);

// Reject non-town stopwords after "I live in ..."
const IGNORED_TOWN_WORDS = new Set([
  'sri lanka',
  'a house',
  'an apartment',
  'my parents',
  'rent',
  'this area',
]);

export function extractConversationalCandidates(
  message: string,
): ConversationalExtractionResult {
  const text = (message ?? '').trim();
  const candidates: ExtractedFieldCandidate[] = [];
  const seen = new Set<SafeConversationalField>();

  const pushCandidate = (field: SafeConversationalField, rawValue: string) => {
    const value = cleanPhrase(rawValue);
    if (!value || seen.has(field)) return;
    seen.add(field);
    candidates.push({
      field,
      value,
      state: 'suggested',
      source: 'conversation_explicit_statement',
      requiresConfirmation: true,
    });
  };

  // Occupation
  for (const rx of OCCUPATION_PATTERNS) {
    const m = rx.exec(text);
    if (m?.[1]) {
      const cleaned = cleanPhrase(m[1]).toLowerCase();
      if (cleaned.length >= 3 && !IGNORED_OCCUPATION_WORDS.has(cleaned)) {
        const titled = cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
        pushCandidate('occupation', titled);
        break;
      }
    }
  }

  // Employment sector
  for (const rule of SECTOR_RULES) {
    if (rule.pattern.test(text)) {
      pushCandidate('employmentSector', rule.label);
      break;
    }
  }

  // Current town
  for (const rx of TOWN_PATTERNS) {
    const m = rx.exec(text);
    if (m?.[1]) {
      const cleaned = cleanPhrase(m[1]);
      if (cleaned.length >= 3 && !IGNORED_TOWN_WORDS.has(cleaned.toLowerCase())) {
        pushCandidate('currentTown', cleaned);
        break;
      }
    }
  }

  // Source of funds
  for (const rule of SOURCE_OF_FUNDS_RULES) {
    if (rule.pattern.test(text)) {
      pushCandidate('sourceOfFunds', rule.label);
      break;
    }
  }

  // Investment objective
  for (const rule of OBJECTIVE_RULES) {
    if (rule.pattern.test(text)) {
      pushCandidate('investmentObjective', rule.label);
      break;
    }
  }

  const restrictedNeverInferred: RestrictedDeclarationNotice[] =
    RESTRICTED_DECLARATION_FIELDS.map((field) => ({
      field,
      state: 'missing',
      requiresExplicitDeclaration: true,
      promptReason: RESTRICTED_REASON[field],
    }));

  return {
    candidates,
    restrictedNeverInferred,
    mentionedRestrictedDeclaration: RESTRICTED_MENTION_PATTERN.test(text),
  };
}
