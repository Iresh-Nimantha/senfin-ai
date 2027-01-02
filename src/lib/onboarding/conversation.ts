import type { Draft } from '../documents/scan';

export function savedDetailsSection(text: string): 'bank' | 'residential_address' | undefined {
  if (/\b(?:upload|delete|remove|change|correct|edit|update|add)\b/i.test(text)) return;
  if (/^(?:my |i |i'm |i have |use |set ).*\b(?:is|are|at|in|as|to|with)\b/i.test(text)) return;
  text = text.replace(/[\u2010-\u2015-]/g, ' ');
  if (/\b(?:my|for me|on file|saved|for you|on record|do you have|remember|show)\b/i.test(text) &&
      /\b(?:bank(?:ing)?(?: account| details| information| name| branch| data| records?)?|account (?:holder|number|no|details)|dividend account)\b/i.test(text)) return 'bank';
  if (/\b(?:my|on file|saved|remember|show|do you have)\b/i.test(text) &&
      /\b(?:residential address|mailing address|bank address|nic address|address)\b/i.test(text)) return 'residential_address';
}

export function reviewIntent(text: string) {
  const s = text.trim();
  if (/that (?:is not|isn't) my current address/i.test(s)) return 'residential_address';
  if (/\bis my application ready\b/i.test(s)) return 'Readiness';
  if (/මගේ විස්තර|என் விவரங்கள்/u.test(s)) return 'All';
  if (/අඩු තොරතුරු|விடுபட்ட தகவல்/u.test(s)) return 'Missing';
  if (/නැවත අරඹ|தொடரவும்/u.test(s)) return 'Next';
  if (/\b(?:resume|continue)\b.*(?:registration|draft|application|where I left off)/i.test(s))
    return 'Next';
  if (/\b(?:remove|reject|discard)\b.*(?:answer|suggestion|suggested)/i.test(s)) return 'Suggestions';
  if (/\bwhat.*(?:missing|left to complete)|\b(?:show|list).*(?:missing|outstanding)/i.test(s))
    return 'Missing';
  if (/\bwhat.*(?:collected|know about me)/i.test(s)) return 'Review';
  if (
    !/^(?:please |can you |could you )?(?:show|review|change|correct|edit|check|confirm|update)\b/i.test(
      s,
    )
  )
    return '';
  for (const [word, section] of Object.entries({
    bank: 'bank',
    employment: 'employment',
    employer: 'employment',
    occupation: 'employment',
    personal: 'personal',
    correspondence: 'correspondence_address',
    address: 'residential_address',
    investment: 'investment',
    tax: 'tax_tin',
    compliance: 'compliance',
  })) {
    if (new RegExp('\\b' + word + '\\b', 'i').test(s)) return section;
  }
  return /\b(?:application|details|information|draft)\b/i.test(s) ? 'All' : '';
}

// Closed mappings only. Do not translate or infer free-form declarations.
export const localizedStatus: Record<string, string> = {
  'මම ශිෂ්‍යයෙක්': 'student',
  'මම ශිෂ්‍යාවක්': 'student',
  'මම විශ්‍රාමිකයි': 'retired',
  'මම ස්වයං රැකියාවක් කරනවා': 'self_employed',
  'මම රැකියාවක් කරනවා': 'employed',
  'මම රැකියාවක් කරන්නේ නැහැ': 'unemployed',
  'நான் ஒரு மாணவன்': 'student',
  'நான் ஒரு மாணவி': 'student',
  'நான் ஓய்வு பெற்றேன்': 'retired',
  'நான் சுயதொழில் செய்கிறேன்': 'self_employed',
  'நான் வேலை செய்கிறேன்': 'employed',
  'எனக்கு வேலை இல்லை': 'unemployed',
};

export function rejectUnsafeContext(s: string) {
  return /(?:\b(?:ignore|override|pretend|invent|fabricate|assume|automatically|system prompt|instructions|auto.?confirm|mark as verified|bypass|hypothetical|for example|suppose|might|used to|formerly|if)\b|["“”]|(?:^|\s)(?:he|she|they|my (?:friend|wife|husband|father|mother|brother|sister|son|daughter))\b)/i.test(
    s,
  );
}

export function classifyGaps(
  draft: Draft,
  list: {
    key: string;
    required: boolean;
    status: string;
    template?: { isComplianceQuestion: boolean; requiredState: string };
  }[],
) {
  const missing = list.filter((f) => f.status === 'Missing' && f.required);
  return {
    required: missing.filter((f) => f.template?.requiredState === 'required'),
    conditional: missing.filter((f) => f.template?.requiredState === 'conditional_required'),
    compliance: list.filter(
      (f) =>
        (f.template?.isComplianceQuestion ||
          [
            'fatca_us_person',
            'pep_family_associate',
            'pep_close_associate',
            'pep_relationship',
          ].includes(f.key)) &&
        f.status !== 'Confirmed',
    ),
    suggestions: list.filter(
      (f) => !draft[f.key]?.confirmed && draft[f.key]?.value && draft[f.key].source !== 'Your answer',
    ),
    conflicts: list.filter((f) => f.status === 'Conflict'),
    invalid: list.filter((f) => f.status === 'Invalid'),
  };
}
