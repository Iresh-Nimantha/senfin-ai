import type { DetectedIntent } from '../../src/lib/agent/intent';
import type { GenerativeUiBlock } from '../../src/lib/generative-ui/schemas';
import type { DatabaseOnboardingStage, UiOnboardingStageId } from '../../src/lib/validation/schemas';
import type { AgentIntentV2 } from './intent-router';

export interface SourceReference {
  sourceId: string;
  title: string;
  section?: string;
  version?: string;
  publicationStatus?: 'approved' | 'reference' | 'draft';
  excerpt?: string;
}

export interface SuggestedQuestion {
  id: string;
  title: string;
  prompt: string;
}

export interface PublicToolActivityEvent {
  callId: string;
  toolName: string;
  label: string;
  status: 'running' | 'completed' | 'unavailable' | 'denied' | 'failed';
  durationMs?: number;
}

export interface PendingTaskRef {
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
}

export interface AgentResponseContract {
  messageId: string;
  conversationId: string;
  reply: string;
  origin: 'groq_live' | 'phase01_preview_unconfigured' | 'application_state';
  model: string | null;
  intent: DetectedIntent;
  intentV2: AgentIntentV2;
  secondaryIntents: AgentIntentV2[];
  language: 'en' | 'si' | 'ta' | 'mixed';
  shouldActivateOnboarding: boolean;
  shouldPauseOnboarding: boolean;
  shouldResumeOnboarding: boolean;
  mappedDbStage: DatabaseOnboardingStage;
  suggestedUiStage: UiOnboardingStageId | null;
  securityGateActive: boolean;
  disclaimer: string | null;
  uiParts: GenerativeUiBlock[];
  sources: SourceReference[];
  suggestions: SuggestedQuestion[];
  toolActivities: PublicToolActivityEvent[];
  pendingTask: PendingTaskRef | null;
  persistenceStatus: 'persisted' | 'guest_ephemeral' | 'schema_pending' | 'skipped';
  errorState: { code: string; message: string; retryable: boolean } | null;
}

export type AgentStreamEvent =
  | {
      type: 'meta';
      messageId: string;
      conversationId: string;
      intent: DetectedIntent;
      intentV2: AgentIntentV2;
      language: 'en' | 'si' | 'ta' | 'mixed';
      model: string | null;
      origin: 'groq_live' | 'phase01_preview_unconfigured' | 'application_state';
    }
  | { type: 'model'; active: boolean }
  | { type: 'tool_start'; activity: PublicToolActivityEvent }
  | { type: 'tool_end'; activity: PublicToolActivityEvent }
  | { type: 'token'; delta: string }
  | { type: 'ui_part'; block: GenerativeUiBlock }
  | { type: 'sources'; sources: SourceReference[] }
  | { type: 'suggestions'; suggestions: SuggestedQuestion[] }
  | { type: 'done'; response: AgentResponseContract; guest: unknown | null; authenticated: boolean }
  | { type: 'error'; error: string; code?: string; retryable: boolean; guest?: unknown | null };
