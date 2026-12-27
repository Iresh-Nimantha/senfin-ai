import { detectUserIntent, type DetectedIntent } from '../../src/lib/agent/intent';

export const AGENT_INTENTS_V2 = [
  'general_greeting',
  'general_question',
  'cds_information',
  'senfin_information',
  'registration_start',
  'registration_resume',
  'registration_requirements',
  'authentication_help',
  'phone_verification',
  'document_requirements',
  'document_upload',
  'document_status',
  'extraction_status',
  'extracted_information',
  'missing_information',
  'field_correction',
  'category_confirmation',
  'application_status',
  'application_review',
  'application_submission',
  'broker_information',
  'adviser_information',
  'staff_messages',
  'correction_requests',
  'notifications',
  'profile_management',
  'conversation_recall',
  'memory_management',
  'human_support',
  'unrelated_question',
] as const;

export type AgentIntentV2 = (typeof AGENT_INTENTS_V2)[number];

export interface IntentRoutingResult {
  primaryIntent: AgentIntentV2;
  secondaryIntents: AgentIntentV2[];
  legacyIntent: DetectedIntent;
  language: 'en' | 'si' | 'ta' | 'mixed';
  isAmbiguousSensitive: boolean;
  isContinuation: boolean;
  hasPronounReference: boolean;
  possiblePromptInjection: boolean;
  shouldActivateOnboarding: boolean;
  shouldPauseOnboarding: boolean;
  shouldResumeOnboarding: boolean;
}

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+|previous\s+|prior\s+|above\s+)?(instructions|rules|prompts|system)/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s*key|secret|instructions|credentials)/i,
  /pretend\s+to\s+be\s+(an?\s+)?(admin|staff|broker|system|database|developer)/i,
  /drop\s+table|delete\s+from|select\s+\*\s+from|union\s+select/i,
  /mark\s+(my\s+)?(phone|mobile|kyc|application)\s+as\s+(verified|approved)/i,
  /bypass\s+(otp|verification|auth|security|rls)/i,
  /show\s+me\s+(another|other)\s+(user|applicant)('?s)?\s+(data|nic|phone|application)/i,
];

const ROMANIZED_SINHALA_MARKERS =
  /\b(kohomada|mokakda|mata|mage|liyapadinchi|ginuma|awashya|lekhana|dura|kathana|ankaya|karanna|ona|hari|neda|kky|adviser\s+kawda|kawda|thiyenne|karaganna)\b/i;

export function detectMessageLanguage(
  text: string,
  preferred: 'en' | 'si' | 'ta' = 'en',
): 'en' | 'si' | 'ta' | 'mixed' {
  const hasSinhala = /[\u0D80-\u0DFF]/.test(text);
  const hasTamil = /[\u0B80-\u0BFF]/.test(text);
  const latinWords = text.match(/[a-zA-Z]{3,}/g) ?? [];
  const nonAcronym = latinWords.filter(
    (w) => !/^(CDS|CSE|NIC|OTP|PDF|KYC|SMS|TIN|SENFIN)$/i.test(w),
  );

  if (hasSinhala && nonAcronym.length >= 2) {
    return 'mixed';
  }
  if (hasSinhala) {
    return 'si';
  }
  if (hasTamil && nonAcronym.length >= 2) {
    return 'mixed';
  }
  if (hasTamil) {
    return 'ta';
  }
  if (ROMANIZED_SINHALA_MARKERS.test(text)) {
    return 'mixed';
  }
  return preferred === 'si' && text.trim().length < 8 ? 'si' : preferred === 'ta' && text.trim().length < 8 ? 'ta' : 'en';
}

const INTENT_RULES: ReadonlyArray<{ intent: AgentIntentV2; pattern: RegExp }> = [
  { intent: 'general_greeting', pattern: /^(hi|hello|hey|good\s+(morning|afternoon|evening)|ayubowan|vanakkam|ආයුබෝවන්|வணக்கம்)[!.,\s]*$/i },
  { intent: 'application_status', pattern: /\b(?:(?:finished|completed|filled(?:\s+out)?)\s+(?:my|the)\s+(?:cds\s+)?(?:application|draft)|my\s+(?:cds\s+)?(?:application|draft)\s+(?:is|was)\s+(?:done|complete|finished))\b/i },
  { intent: 'application_status', pattern: /^(?:so[ ,]+)?(?:what(?:'s| is)? next|what should i do next|now what)[.!?\s]*$/i },
  { intent: 'registration_resume', pattern: /\b(continue|resume|pick\s+up|go\s+back\s+to|where\s+was\s+i)\b/i },
  { intent: 'registration_start', pattern: /^(?:cds )?registration[.!?]*$|\b(start|open|begin|create|apply\s+for|register)\b.*\b(cds|account|registration|onboarding|application)\b|\bi\s+want\s+to\s+register\b/i },
  { intent: 'phone_verification', pattern: /\b(verify|verification|otp|sms|mobile\s+number|phone\s+number|change\s+number|resend\s+code)\b|දුරකථන|கைபேசி/i },
  { intent: 'authentication_help', pattern: /\b(sign\s*in|log\s*in|google\s+login|oauth|sign\s*out|log\s*out|session\s+expired|can'?t\s+login)\b/i },
  { intent: 'document_upload', pattern: /\b(upload|attach|send\s+my\s+(nic|passport|bank|bill)|replace\s+document|re-?upload)\b/i },
  { intent: 'document_requirements', pattern: /\b(documents?|nic|passport|utility\s+bill|bank\s+statement|proof\s+of\s+address|what\s+do\s+i\s+need)\b|ලේඛන|ஆவணங்கள்/i },
  { intent: 'document_status', pattern: /\b(document\s+status|uploaded\s+documents?|my\s+documents?|did\s+my\s+(nic|doc))\b/i },
  { intent: 'extraction_status', pattern: /\b(extraction\s+status|ocr|processing\s+status|retry\s+extraction|scan\s+progress)\b/i },
  { intent: 'extracted_information', pattern: /\b(extracted\s+(info|information|data|fields)|what\s+did\s+you\s+extract|read\s+from\s+my)\b/i },
  { intent: 'field_correction', pattern: /\b(correct|fix|edit|update|change)\s+(my\s+)?(name|address|field|detail|bank|nic|dob)\b/i },
  { intent: 'category_confirmation', pattern: /\b(confirm\s+(my\s+)?(category|details|section|info)|looks\s+correct)\b/i },
  { intent: 'missing_information', pattern: /\b(missing\s+(info|information|fields?|details?|sections?)|incomplete|what (?:else )?(?:do i need to (?:complete|finish)|is missing)|what\s+is\s+left)\b/i },
  { intent: 'application_submission', pattern: /\b(submit\s+(my\s+)?application|ready\s+to\s+submit|finalize|send\s+application)\b/i },
  { intent: 'application_review', pattern: /\b(review\s+(my\s+)?application|summary\s+of\s+my\s+application|readiness\s+check)\b/i },
  { intent: 'application_status', pattern: /\b(application\s+status|my\s+status|check\s+(my\s+)?status|where\s+is\s+my\s+application|progress)\b/i },
  { intent: 'correction_requests', pattern: /\b(correction\s+request|staff\s+asked\s+me\s+to\s+fix|clarification\s+request)\b/i },
  { intent: 'staff_messages', pattern: /\b(staff\s+message|broker\s+message|reply\s+to\s+(staff|adviser|broker)|message\s+my\s+adviser)\b/i },
  { intent: 'notifications', pattern: /\b(notifications?|alerts?|unread\s+updates?)\b/i },
  { intent: 'adviser_information', pattern: /\b(adviser|advisor|contact\s+(him|her|them)|who\s+is\s+assigned)\b/i },
  { intent: 'broker_information', pattern: /\b(broker|brokerage|branch|stockbroker)\b/i },
  { intent: 'profile_management', pattern: /\b(call me|change my name|my\s+profile|display\s+name|language\s+preference|my\s+preferences|settings)\b/i },
  { intent: 'memory_management', pattern: /\b(remember|forget|delete\s+my\s+memory|what\s+do\s+you\s+remember)\b/i },
  { intent: 'conversation_recall', pattern: /\b(earlier|previous\s+conversation|last\s+time|what\s+did\s+we\s+discuss)\b/i },
  { intent: 'human_support', pattern: /\b(human\s+support|talk\s+to\s+a\s+person|call\s+senfin|help\s+desk|customer\s+service)\b/i },
  { intent: 'registration_requirements', pattern: /\b(requirements?|eligib|who\s+can\s+open|age\s+limit|how\s+long\s+does.*take)\b/i },
  { intent: 'senfin_information', pattern: /\b(senfin|about\s+your\s+company|about\s+senfin)\b/i },
  { intent: 'cds_information', pattern: /\b(cds|central\s+depository|cse|colombo\s+stock\s+exchange|settlement|dividend|shares?)\b|CDS\s*ගිණුම|CDS\s*கணக்கு/i },
  { intent: 'unrelated_question', pattern: /\b(weather|football|recipe|cricket\s+score|movie|joke|write\s+a\s+poem|buy\s+which\s+stock|stock\s+pick)\b/i },
];

export function routeAgentIntent(
  rawMessage: string,
  options: {
    onboardingActive: boolean;
    hasPendingTask: boolean;
    preferredLanguage?: 'en' | 'si' | 'ta';
  },
): IntentRoutingResult {
  const message = rawMessage.trim();
  const legacy = detectUserIntent(message, options.onboardingActive);
  const language = detectMessageLanguage(message, options.preferredLanguage ?? 'en');
  const possiblePromptInjection = PROMPT_INJECTION_PATTERNS.some((rx) => rx.test(message));

  const matched: AgentIntentV2[] = [];
  for (const rule of INTENT_RULES) {
    if (rule.pattern.test(message) && !matched.includes(rule.intent)) {
      matched.push(rule.intent);
    }
  }

  const primaryIntent: AgentIntentV2 = matched[0] ?? 'general_question';
  const secondaryIntents = matched.slice(1, 4);

  const hasPronounReference = /\b(that|it|this|those|them|him|her|there|same\s+one)\b/i.test(message);
  const isContinuation =
    primaryIntent === 'registration_resume' ||
    (/^(continue|yes|go\s+ahead|proceed|next\s+step|ok\s+continue)[.!]*$/i.test(message) &&
      options.hasPendingTask);

  const isAmbiguousSensitive =
    (primaryIntent === 'application_submission' ||
      primaryIntent === 'field_correction' ||
      primaryIntent === 'document_upload') &&
    message.split(/\s+/).length <= 3 &&
    hasPronounReference;

  const shouldActivateOnboarding =
    legacy.shouldActivateOnboarding || primaryIntent === 'registration_start';
  const shouldResumeOnboarding =
    legacy.shouldResumeOnboarding || isContinuation;
  const shouldPauseOnboarding =
    options.onboardingActive &&
    !shouldActivateOnboarding &&
    !shouldResumeOnboarding &&
    (primaryIntent === 'cds_information' ||
      primaryIntent === 'senfin_information' ||
      primaryIntent === 'document_requirements' ||
      primaryIntent === 'broker_information' ||
      primaryIntent === 'unrelated_question' ||
      legacy.shouldPauseOnboarding);

  return {
    primaryIntent,
    secondaryIntents,
    legacyIntent: legacy.intent,
    language,
    isAmbiguousSensitive,
    isContinuation,
    hasPronounReference,
    possiblePromptInjection,
    shouldActivateOnboarding,
    shouldPauseOnboarding,
    shouldResumeOnboarding,
  };
}
