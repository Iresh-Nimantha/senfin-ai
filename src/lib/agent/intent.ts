export type DetectedIntent =
  | 'start_registration'
  | 'resume_registration'
  | 'pause_registration'
  | 'documents_inquiry'
  | 'cds_general_inquiry'
  | 'application_status'
  | 'broker_adviser_inquiry'
  | 'senfin_info'
  | 'general_question';

export interface IntentDetectionResult {
  intent: DetectedIntent;
  confidence: 'high' | 'medium' | 'low';
  shouldActivateOnboarding: boolean;
  shouldPauseOnboarding: boolean;
  shouldResumeOnboarding: boolean;
  matchedPhrase: string | null;
}

const START_REGISTRATION_PATTERNS: readonly RegExp[] = [
  /\b(open|start|create|register|apply for|begin)\b.{0,24}\b(cds|account|registration|onboarding)\b/i,
  /\bi want to register\b/i,
  /\bstart my application\b/i,
  /\bbegin onboarding\b/i,
  /\bcds ගිණුම.{0,12}(ආරම්භ|විවෘත)/i,
  /\bcds கணக்கு.{0,12}(தொடங்க|திறக்க)/i,
];

const RESUME_PATTERNS: readonly RegExp[] = [
  /\b(resume|continue|go back to|return to)\b.{0,24}\b(registration|onboarding|application|cds)\b/i,
  /\bcontinue where i left off\b/i,
];

const PAUSE_PATTERNS: readonly RegExp[] = [
  /\b(pause|stop|hold|exit|cancel for now)\b.{0,24}\b(registration|onboarding|application)\b/i,
];

const DOCUMENTS_PATTERNS: readonly RegExp[] = [
  /\b(document|documents|nic|passport|billing proof|address proof|bank statement|kyc)\b/i,
];

const STATUS_PATTERNS: readonly RegExp[] = [
  /\b(status|track|progress|pending|approved|reviewing)\b.{0,24}\b(application|cds|account)?\b/i,
];

const BROKER_PATTERNS: readonly RegExp[] = [
  /\b(brokers?|advisers?|advisors?|branch(?:es)?|investment advisers?|stockbrokers?)\b/i,
];

const SENFIN_PATTERNS: readonly RegExp[] = [
  /\b(senfin|senkadagala)\b/i,
];

const CDS_GENERAL_PATTERNS: readonly RegExp[] = [
  /\b(what is|how does|explain|tell me about)\b.{0,20}\b(cds|central depository|cse)\b/i,
  /\b(cds account|central depository system|colombo stock exchange)\b/i,
];

function matchFirst(text: string, patterns: readonly RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return match[0];
    }
  }
  return null;
}

/**
 * Deterministic client-and-server-safe intent classifier for Phase 01.
 * Ensures onboarding NEVER activates accidentally on general questions.
 */
export function detectUserIntent(
  rawMessage: string,
  onboardingActive: boolean,
): IntentDetectionResult {
  const message = rawMessage.trim();

  if (!message) {
    return {
      intent: 'general_question',
      confidence: 'low',
      shouldActivateOnboarding: false,
      shouldPauseOnboarding: false,
      shouldResumeOnboarding: false,
      matchedPhrase: null,
    };
  }

  const resumeMatch = matchFirst(message, RESUME_PATTERNS);
  if (resumeMatch) {
    return {
      intent: 'resume_registration',
      confidence: 'high',
      shouldActivateOnboarding: false,
      shouldPauseOnboarding: false,
      shouldResumeOnboarding: true,
      matchedPhrase: resumeMatch,
    };
  }

  const pauseMatch = matchFirst(message, PAUSE_PATTERNS);
  if (pauseMatch) {
    return {
      intent: 'pause_registration',
      confidence: 'high',
      shouldActivateOnboarding: false,
      shouldPauseOnboarding: true,
      shouldResumeOnboarding: false,
      matchedPhrase: pauseMatch,
    };
  }

  const startMatch = matchFirst(message, START_REGISTRATION_PATTERNS);
  // Guard against questions like "What documents do I need to open a CDS account?"
  const isInformationalQuestion =
    /^(what|how|why|when|where|can you explain|tell me|which|do i need|are there)\b/i.test(
      message,
    ) && !/\b(want to|would like to|ready to|help me|let's|start now)\b/i.test(message);

  if (startMatch && !isInformationalQuestion) {
    return {
      intent: 'start_registration',
      confidence: 'high',
      shouldActivateOnboarding: true,
      shouldPauseOnboarding: false,
      shouldResumeOnboarding: false,
      matchedPhrase: startMatch,
    };
  }

  const documentsMatch = matchFirst(message, DOCUMENTS_PATTERNS);
  if (documentsMatch) {
    return {
      intent: 'documents_inquiry',
      confidence: 'high',
      shouldActivateOnboarding: false,
      shouldPauseOnboarding: onboardingActive,
      shouldResumeOnboarding: false,
      matchedPhrase: documentsMatch,
    };
  }

  const statusMatch = matchFirst(message, STATUS_PATTERNS);
  if (statusMatch) {
    return {
      intent: 'application_status',
      confidence: 'medium',
      shouldActivateOnboarding: false,
      shouldPauseOnboarding: false,
      shouldResumeOnboarding: false,
      matchedPhrase: statusMatch,
    };
  }

  const brokerMatch = matchFirst(message, BROKER_PATTERNS);
  if (brokerMatch) {
    return {
      intent: 'broker_adviser_inquiry',
      confidence: 'high',
      shouldActivateOnboarding: false,
      shouldPauseOnboarding: onboardingActive,
      shouldResumeOnboarding: false,
      matchedPhrase: brokerMatch,
    };
  }

  const senfinMatch = matchFirst(message, SENFIN_PATTERNS);
  if (senfinMatch) {
    return {
      intent: 'senfin_info',
      confidence: 'medium',
      shouldActivateOnboarding: false,
      shouldPauseOnboarding: onboardingActive,
      shouldResumeOnboarding: false,
      matchedPhrase: senfinMatch,
    };
  }

  const cdsMatch = matchFirst(message, CDS_GENERAL_PATTERNS);
  if (cdsMatch) {
    return {
      intent: 'cds_general_inquiry',
      confidence: 'high',
      shouldActivateOnboarding: false,
      shouldPauseOnboarding: onboardingActive,
      shouldResumeOnboarding: false,
      matchedPhrase: cdsMatch,
    };
  }

  return {
    intent: 'general_question',
    confidence: 'low',
    shouldActivateOnboarding: false,
    shouldPauseOnboarding: false,
    shouldResumeOnboarding: false,
    matchedPhrase: null,
  };
}
