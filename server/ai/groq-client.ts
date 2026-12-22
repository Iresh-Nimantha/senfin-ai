import { getServerConfig } from '../config/env';

export interface GroqMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GroqGenerationResult {
  status: 'ok' | 'unconfigured' | 'error';
  content: string | null;
  model: string | null;
  errorMessage?: string;
}

const SENFIN_SYSTEM_PROMPT = `You are the Senfin AI CDS Onboarding Assistant for Sri Lankan Central Depository Systems (CDS) accounts.

Rules:
1. Be concise, accurate, calm, and helpful in English, Sinhala, or Tamil matching the user's language.
2. Answer general questions about CDS accounts, Senfin, required KYC documents, broker companies, branches, and investment advisers.
3. Never invent applicant personal information, account numbers, application statuses, or broker assignments.
4. Never automatically confirm compliance declarations or applicant consent.
5. Remind users that live applicant onboarding submission and sensitive document uploads are disabled during Phase 01 pending database security remediation.
6. Format helpful responses using clean Markdown without unnecessary fluff.`;

/**
 * Server-only Groq Chat Completions integration.
 * GROQ_API_KEY never leaves the server runtime.
 */
export async function generateGroqReply(
  messages: GroqMessage[],
  signal?: AbortSignal,
): Promise<GroqGenerationResult> {
  const config = getServerConfig();
  if (!config.groqConfigured) {
    return {
      status: 'unconfigured',
      content: null,
      model: null,
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20_000);
  if (signal) {
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.groqApiKey}`,
      },
      body: JSON.stringify({
        model: config.groqModel,
        messages: [{ role: 'system', content: SENFIN_SYSTEM_PROMPT }, ...messages],
        temperature: 0.3,
        max_tokens: 900,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        status: 'error',
        content: null,
        model: config.groqModel,
        errorMessage: `AI provider returned status ${response.status}.`,
      };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      model?: string;
    };

    const content = payload.choices?.[0]?.message?.content?.trim() || null;
    if (!content) {
      return {
        status: 'error',
        content: null,
        model: config.groqModel,
        errorMessage: 'AI provider returned an empty response.',
      };
    }

    return {
      status: 'ok',
      content,
      model: payload.model || config.groqModel,
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === 'AbortError';
    return {
      status: 'error',
      content: null,
      model: config.groqModel,
      errorMessage: isAbort
        ? 'The AI request timed out before completing.'
        : 'Unable to reach the configured AI service.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
