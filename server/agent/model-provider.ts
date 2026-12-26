import { ChatGroq } from '@langchain/groq';
import { getServerConfig } from '../config/env';

export interface GroqModelProbeResult {
  reachable: boolean;
  availableModels: string[];
  selectedModelAvailable: boolean;
  fallbackModelAvailable: boolean;
  errorStatus?: number;
  errorMessage?: string;
}

/**
 * Safely probes Groq's /models endpoint to confirm active non-retired models without logging API keys.
 */
export async function probeGroqModels(signal?: AbortSignal): Promise<GroqModelProbeResult> {
  const config = getServerConfig();
  if (!config.groqConfigured) {
    return {
      reachable: false,
      availableModels: [],
      selectedModelAvailable: false,
      fallbackModelAvailable: false,
      errorMessage: 'GROQ_API_KEY is not configured on the server.',
    };
  }

  try {
    const response = await fetch('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${config.groqApiKey}` },
      signal,
    });
    if (!response.ok) {
      return {
        reachable: false,
        availableModels: [],
        selectedModelAvailable: false,
        fallbackModelAvailable: false,
        errorStatus: response.status,
        errorMessage: `Groq models endpoint returned HTTP ${response.status}.`,
      };
    }
    const payload = (await response.json()) as { data?: Array<{ id?: string }> };
    const availableModels = (payload.data ?? [])
      .map((m) => m.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .sort();

    return {
      reachable: true,
      availableModels,
      selectedModelAvailable: availableModels.includes(config.groqModel),
      fallbackModelAvailable: availableModels.includes(config.groqFallbackModel),
    };
  } catch {
    return {
      reachable: false,
      availableModels: [],
      selectedModelAvailable: false,
      fallbackModelAvailable: false,
      errorMessage: 'Unable to reach Groq models endpoint.',
    };
  }
}

export function createGroqChatModel(params?: {
  modelOverride?: string;
  temperature?: number;
  maxTokens?: number;
}): ChatGroq {
  const config = getServerConfig();
  if (!config.groqConfigured) {
    throw new Error('GROQ_API_KEY is not configured.');
  }
  const model = params?.modelOverride || config.groqModel;
  return new ChatGroq({
    apiKey: config.groqApiKey,
    model,
    ...(/^openai\/gpt-oss-(20|120)b$/.test(model) ? { reasoningEffort: 'low' as const } : {}),
    temperature: params?.temperature ?? 0.25,
    maxTokens: params?.maxTokens ?? 1024,
    maxRetries: 0, // Retries managed explicitly in orchestrator for observability & fallback control
    timeout: config.aiRequestTimeoutMs,
  });
}

export function classifyProviderError(error: unknown): {
  code: 'RATE_LIMIT' | 'TIMEOUT' | 'MODEL_NOT_FOUND' | 'AUTH_ERROR' | 'ABORTED' | 'NETWORK_ERROR' | 'INVALID_OUTPUT';
  retryable: boolean;
  userMessage: string;
} {
  const raw = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  const lower = raw.toLowerCase();
  if ((error as { status?: number } | null)?.status === 400 || lower.includes('invalid_request_error')) {
    return {
      code: 'INVALID_OUTPUT',
      retryable: false,
      userMessage: 'The AI provider rejected this request. Please start a new chat or contact support.',
    };
  }

  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('etimedout')) {
    return {
      code: 'TIMEOUT',
      retryable: true,
      userMessage: 'The AI response timed out. Please retry your message.',
    };
  }
  if (lower.includes('abort') || lower.includes('cancelled') || lower.includes('canceled')) {
    return {
      code: 'ABORTED',
      retryable: false,
      userMessage: 'Generation was stopped.',
    };
  }
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many requests')) {
    return {
      code: 'RATE_LIMIT',
      retryable: true,
      userMessage: 'The AI assistant is temporarily busy. Please wait a moment and try again.',
    };
  }
  if (lower.includes('404') || lower.includes('model_not_found') || lower.includes('decommissioned')) {
    return {
      code: 'MODEL_NOT_FOUND',
      retryable: false,
      userMessage: 'The configured Groq AI model is currently unavailable on the provider.',
    };
  }
  if (lower.includes('401') || lower.includes('invalid api key') || lower.includes('unauthorized')) {
    return {
      code: 'AUTH_ERROR',
      retryable: false,
      userMessage: 'AI provider authentication failed. An administrator must verify server configuration.',
    };
  }
  return {
    code: 'NETWORK_ERROR',
    retryable: true,
    userMessage: 'Unable to reach the AI assistant right now. Please try again.',
  };
}
