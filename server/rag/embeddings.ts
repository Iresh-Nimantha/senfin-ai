export const REQUIRED_EMBEDDING_DIMENSIONS = 1024;
export const DEFAULT_GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';

export type SupportedEmbeddingProvider = 'gemini' | 'google';

export interface EmbeddingConfig {
  provider: SupportedEmbeddingProvider | null;
  rawProvider: string;
  model: string;
  apiKeyConfigured: boolean;
  dimensions: number;
  supported: boolean;
}

export interface EmbeddingResult {
  status: 'ok' | 'provider_unconfigured' | 'unsupported_provider' | 'provider_error';
  provider: string;
  model: string;
  dimensions: number;
  vector: number[] | null;
  error?: string;
}

export function getEmbeddingConfig(env: NodeJS.ProcessEnv = process.env): EmbeddingConfig {
  const rawProvider = (env.EMBEDDING_PROVIDER || (env.EMBEDDING_API_KEY ? 'gemini' : '')).trim().toLowerCase();
  const provider: SupportedEmbeddingProvider | null =
    rawProvider === 'gemini' || rawProvider === 'google' ? rawProvider : null;
  const model = (env.EMBEDDING_MODEL || DEFAULT_GEMINI_EMBEDDING_MODEL).trim().replace(/^models\//, '');
  const apiKeyConfigured = Boolean((env.EMBEDDING_API_KEY || '').trim());
  return {
    provider,
    rawProvider,
    model,
    apiKeyConfigured,
    dimensions: REQUIRED_EMBEDDING_DIMENSIONS,
    supported: provider !== null,
  };
}

/**
 * Generates a 1024-dim embedding matching pgvector `vector(1024)` using Gemini's REST API.
 * Strictly server-side; returns honest status when unconfigured (never fabricates vectors).
 */
export async function generateKnowledgeEmbedding(
  text: string,
  options?: { taskType?: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY'; signal?: AbortSignal },
): Promise<EmbeddingResult> {
  const cfg = getEmbeddingConfig();
  const apiKey = (process.env.EMBEDDING_API_KEY || '').trim();

  if (!cfg.rawProvider || !apiKey) {
    return {
      status: 'provider_unconfigured',
      provider: cfg.rawProvider || 'none',
      model: cfg.model,
      dimensions: cfg.dimensions,
      vector: null,
      error: 'EMBEDDING_PROVIDER and EMBEDDING_API_KEY are not configured.',
    };
  }
  if (!cfg.supported) {
    return {
      status: 'unsupported_provider',
      provider: cfg.rawProvider,
      model: cfg.model,
      dimensions: cfg.dimensions,
      vector: null,
      error: `Unsupported EMBEDDING_PROVIDER "${cfg.rawProvider}". Expected "gemini" or "google".`,
    };
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:embedContent`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model: `models/${cfg.model}`,
        content: { parts: [{ text }] },
        ...(cfg.model === 'gemini-embedding-001' ? { taskType: options?.taskType ?? 'RETRIEVAL_QUERY' } : {}),
        outputDimensionality: cfg.dimensions,
      }),
      signal: options?.signal ?? AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return {
        status: 'provider_error',
        provider: cfg.provider!,
        model: cfg.model,
        dimensions: cfg.dimensions,
        vector: null,
        error: `Embedding provider returned HTTP ${response.status}.`,
      };
    }

    const payload = (await response.json()) as { embedding?: { values?: number[] } };
    const values = payload.embedding?.values;
    if (!Array.isArray(values) || values.length !== cfg.dimensions || !values.every(Number.isFinite) || !values.some(v => v !== 0)) {
      return {
        status: 'provider_error',
        provider: cfg.provider!,
        model: cfg.model,
        dimensions: cfg.dimensions,
        vector: null,
        error: `Expected ${cfg.dimensions}-dim vector, received ${Array.isArray(values) ? values.length : 0}.`,
      };
    }

    return {
      status: 'ok',
      provider: cfg.provider!,
      model: cfg.model,
      dimensions: values.length,
      vector: values,
    };
  } catch {
    return {
      status: 'provider_error',
      provider: cfg.provider!,
      model: cfg.model,
      dimensions: cfg.dimensions,
      vector: null,
      error: 'Unable to reach embedding provider.',
    };
  }
}
