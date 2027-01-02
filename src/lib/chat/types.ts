import type { DetectedIntent } from '@/src/lib/agent/intent';
import type { DatabaseOnboardingStage, UiOnboardingStageId } from '@/src/lib/validation/schemas';

export type ChatMessageRole = 'user' | 'assistant' | 'system';

export type ResponseOrigin =
  | 'groq_live'
  | 'application_state'
  | 'phase01_preview_unconfigured'
  | 'local_user'
  | 'system_notice';

export interface ToolActivityView {
  callId: string;
  toolName: string;
  label: string;
  status: 'running' | 'completed' | 'unavailable' | 'denied' | 'failed';
  durationMs?: number;
}

export interface SourceCitationView {
  sourceId: string;
  title: string;
  section?: string;
  version?: string;
  publicationStatus?: 'approved' | 'reference' | 'draft';
  excerpt?: string;
}

export interface SuggestedFollowUpView {
  id: string;
  title: string;
  prompt: string;
}

export interface PendingTaskView {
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

export interface ChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  createdAtIso: string;
  origin: ResponseOrigin;
  intent?: DetectedIntent;
  taskIntent?: string;
  saveFailed?: boolean;
  thinking?: boolean;
  isStreaming?: boolean;
  errorMessage?: string;
  feedback?: 'up' | 'down' | null;
  uiBlock?: unknown;
  uiParts?: unknown[];
  toolActivities?: ToolActivityView[];
  sources?: SourceCitationView[];
  suggestions?: SuggestedFollowUpView[];
}

export interface ConversationThread {
  id: string;
  title: string;
  updatedAtLabel: string;
  updatedAtIso: string;
  category: 'general' | 'onboarding' | 'documents' | 'broker';
  isPreviewSample: boolean;
  archived?: boolean;
  pendingTask?: PendingTaskView | null;
  messages: ChatMessage[];
}

export interface ChatApiResponse {
  conversationId: string;
  reply: string;
  origin: 'groq_live' | 'phase01_preview_unconfigured' | 'application_state';
  model: string | null;
  intent: DetectedIntent;
  shouldActivateOnboarding: boolean;
  shouldPauseOnboarding: boolean;
  shouldResumeOnboarding: boolean;
  mappedDbStage: DatabaseOnboardingStage;
  suggestedUiStage: UiOnboardingStageId | null;
  securityGateActive: boolean;
  disclaimer: string | null;
}

export interface StructuredUiBlock {
  type: 'checklist' | 'stage_notice' | 'security_gate' | 'adaptive_prompt';
  title: string;
  items: string[];
}

export interface AgentToolDefinition {
  name: string;
  description: string;
  requiresAuth: boolean;
  readOnly: boolean;
}
