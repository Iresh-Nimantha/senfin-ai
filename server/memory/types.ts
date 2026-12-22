import type { UiOnboardingStageId } from '../../src/lib/validation/schemas';

export const SAFE_MEMORY_CATEGORIES = [
  'preferred_language',
  'communication_preference',
  'response_style',
  'onboarding_familiarity',
  'topic_interest',
  'prior_question',
  'pending_task_ref',
  'task_continuity',
  'approved_preference',
  'conversation_summary',
  'ui_preference',
  'broker_comm_preference',
] as const;

export type SafeMemoryCategory = (typeof SAFE_MEMORY_CATEGORIES)[number];

export type MemorySourceType =
  | 'explicit_user'
  | 'extracted_turn'
  | 'conversation_summary'
  | 'system_preference';

export type PersistenceResultStatus =
  | 'ok'
  | 'schema_pending'
  | 'unauthorized'
  | 'guest_ephemeral'
  | 'opt_out'
  | 'suppressed'
  | 'rejected_sensitive'
  | 'not_found'
  | 'error';

export type ResponseStylePreference = 'concise' | 'detailed';
export type ExplanationComplexityPreference = 'beginner' | 'standard';
export type CommunicationChannelPreference = 'in_app' | 'email' | 'phone' | null;

export interface UserPreferencesRecord {
  userId: string;
  personalizationEnabled: boolean;
  memoryExtractionEnabled: boolean;
  preferredLanguage: 'en' | 'si' | 'ta';
  responseStyle: ResponseStylePreference;
  explanationComplexity: ExplanationComplexityPreference;
  communicationChannelPreference: CommunicationChannelPreference;
  suppressedMemoryKeys: string[];
  updatedAtIso: string;
}

export interface MemoryItemRecord {
  id: string;
  userId: string;
  memoryType: SafeMemoryCategory;
  memoryKey: string;
  content: string;
  sourceReference: string | null;
  sourceConversationId: string | null;
  sourceMessageId: string | null;
  sourceType: MemorySourceType;
  version: number;
  confidence: number | null;
  isActive: boolean;
  expiresAtIso: string | null;
  lastUsedAtIso: string | null;
  suppressedAtIso: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface MemoryCandidate {
  memoryType: SafeMemoryCategory;
  memoryKey: string;
  content: string;
  sourceType: MemorySourceType;
  sourceConversationId?: string | null;
  sourceMessageId?: string | null;
  sourceReference?: string | null;
  confidence?: number;
  ttlDays?: number | null;
}

export interface StructuredConversationSummary {
  mainTopics: string[];
  userQuestions: string[];
  guidanceProvided: string[];
  resolvedItems: string[];
  unresolvedQuestions: string[];
  pendingTasks: string[];
  statedPreferences: string[];
  nextRecommendedSteps: string[];
  summaryText: string;
}

export interface ConversationSummaryRecord {
  id: string;
  conversationId: string;
  userId: string;
  summaryText: string;
  structuredSummary: StructuredConversationSummary | null;
  summaryVersion: number;
  promptVersion: string;
  coveredMessageCount: number;
  coveredFromMessageId: string | null;
  summarizedThroughMessageId: string | null;
  modelName: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export type ConversationCategory =
  | 'general'
  | 'onboarding'
  | 'documents'
  | 'broker'
  | 'support';

export interface ConversationRecord {
  id: string;
  userId: string;
  applicationId: string | null;
  title: string;
  category: ConversationCategory;
  isArchived: boolean;
  archivedAtIso: string | null;
  deletedAtIso: string | null;
  lastMessageAtIso: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface StoredMessageRecord {
  taskIntent?: string;
  id: string;
  conversationId: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  clientMessageId: string | null;
  createdAtIso: string;
}

export interface WorkingMemorySnapshot {
  requestId: string;
  conversationId: string;
  activeIntent: string;
  detectedLanguage: 'en' | 'si' | 'ta' | 'mixed';
  recentTopics: string[];
  activeUiStage: UiOnboardingStageId | null;
  pendingClarification: string | null;
  referenceTargets: string[];
}

export interface PendingTaskRecord {
  taskType:
    | 'registration_start'
    | 'phone_verification'
    | 'document_upload'
    | 'field_correction'
    | 'category_confirmation'
    | 'staff_reply'
    | 'application_review';
  stage?: UiOnboardingStageId;
  summary: string;
  createdAtIso: string;
  sourceConversationId?: string | null;
  source: 'active_thread' | 'memory' | 'application_state';
  revalidated: boolean;
  staleReason?: string | null;
}

export interface ContextBudgetAllocation {
  totalBudgetTokens: number;
  reservedResponseTokens: number;
  usablePromptTokens: number;
  personaTokens: number;
  applicantContextTokens: number;
  recentChatTokens: number;
  summaryTokens: number;
  longTermMemoryTokens: number;
  knowledgeAndToolsTokens: number;
}

export interface PersonalizationProfile {
  enabled: boolean;
  displayName: string | null;
  effectiveLanguage: 'en' | 'si' | 'ta';
  responseStyle: ResponseStylePreference;
  explanationComplexity: ExplanationComplexityPreference;
  shouldGreetByName: boolean;
  topicInterests: string[];
  directiveLines: string[];
}
