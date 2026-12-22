import type {
  MemoryItemRecord,
  PersonalizationProfile,
  UserPreferencesRecord,
} from './types';

/**
 * Builds a minimal, privacy-safe personalization directive profile for the prompt layer.
 * Never overrides security rules, verification requirements, or authoritative KYC records.
 */
export function buildPersonalizationProfile(params: {
  isAuthenticated: boolean;
  displayName: string | null;
  profileLanguage: 'en' | 'si' | 'ta';
  detectedTurnLanguage: 'en' | 'si' | 'ta' | 'mixed';
  preferences: UserPreferencesRecord | null;
  memories: ReadonlyArray<MemoryItemRecord>;
  isFirstTurn: boolean;
}): PersonalizationProfile {
  const enabled = params.isAuthenticated
    ? (params.preferences?.personalizationEnabled ?? true)
    : false;

  const baseLanguage = params.preferences?.preferredLanguage ?? params.profileLanguage;
  const effectiveLanguage =
    params.detectedTurnLanguage === 'si' || params.detectedTurnLanguage === 'ta'
      ? params.detectedTurnLanguage
      : baseLanguage;

  if (!enabled) {
    return {
      enabled: false,
      displayName: params.isAuthenticated ? params.displayName : null,
      effectiveLanguage,
      responseStyle: 'concise',
      explanationComplexity: 'beginner',
      shouldGreetByName: params.isAuthenticated && params.isFirstTurn,
      topicInterests: [],
      directiveLines: [],
    };
  }

  const responseStyle = params.preferences?.responseStyle ?? 'concise';
  const explanationComplexity = params.preferences?.explanationComplexity ?? 'beginner';
  const directiveLines: string[] = [];

  if (responseStyle === 'concise') {
    directiveLines.push('Keep responses crisp and concise unless the user asks for more detail.');
  } else {
    directiveLines.push('Provide thorough, step-by-step explanations with helpful context.');
  }

  if (explanationComplexity === 'beginner') {
    directiveLines.push('Use plain, jargon-free language suitable for first-time Sri Lankan CDS applicants.');
  } else {
    directiveLines.push('The user is comfortable with standard financial and CDS terminology.');
  }

  const topicInterests: string[] = [];
  for (const m of params.memories) {
    if (m.memoryType === 'topic_interest') {
      topicInterests.push(m.memoryKey.replace(/^topic_/, '').replace(/_/g, ' '));
    }
    if (m.memoryType === 'onboarding_familiarity') {
      directiveLines.push(m.content);
    }
  }

  return {
    enabled: true,
    displayName: params.displayName,
    effectiveLanguage,
    responseStyle,
    explanationComplexity,
    shouldGreetByName: params.isFirstTurn && Boolean(params.displayName),
    topicInterests: Array.from(new Set(topicInterests)).slice(0, 4),
    directiveLines: Array.from(new Set(directiveLines)).slice(0, 4),
  };
}
