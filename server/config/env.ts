import { config } from 'dotenv';

if (process.env.VERCEL !== '1') config({ path: ['.env.local', '.env'], quiet: true });

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  appUrl: string;
  appOrigin: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabasePublishableKeyConfigured: boolean;
  groqApiKey: string;
  groqModel: string;
  groqFallbackModel: string;
  groqConfigured: boolean;
  aiMaxToolIterations: number;
  aiRequestTimeoutMs: number;
  liveOnboardingEnabled: boolean;
  documentUploadsEnabled: boolean;
  groqVisionApproved: boolean;
  groqVisionModel: string | null;
  documentExternalAiEnabled: boolean;
  groqExtractionModel: string | null;
  extractionPipelineEnabled: boolean;
  configIssues: string[];
}

function normalizeOrigin(rawUrl: string): string {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return '';
  }
}

/**
 * Validates and returns server configuration without ever logging or exposing secret values.
 */
export function getServerConfig(): ServerConfig {
  const port = Number(process.env.PORT) || 3000;
  const nodeEnv = process.env.VERCEL === '1' ? 'production' : process.env.NODE_ENV || 'development';
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const envPublicAppUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  const vercelHost = process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_URL;
  const vercelOrigin = vercelHost ? 'https://' + vercelHost : '';
  const rawAppUrl = envAppUrl || envPublicAppUrl || vercelOrigin || `http://localhost:${port}`;

  const appOrigin = normalizeOrigin(rawAppUrl);
  const groqApiKey = (process.env.GROQ_API_KEY || '').trim();
  const RETIRED_GROQ_MODELS = new Set(['llama-3.3-70b-versatile']);
  const requestedGroqModel = (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim();
  const groqModel = RETIRED_GROQ_MODELS.has(requestedGroqModel)
    ? 'openai/gpt-oss-120b'
    : requestedGroqModel;
  const groqFallbackModel = (process.env.GROQ_FALLBACK_MODEL || 'openai/gpt-oss-20b').trim();
  const rawMaxIter = Number(process.env.AI_MAX_TOOL_ITERATIONS);
  const aiMaxToolIterations =
    Number.isInteger(rawMaxIter) && rawMaxIter >= 1 && rawMaxIter <= 12 ? rawMaxIter : 6;
  const rawTimeout = Number(process.env.AI_REQUEST_TIMEOUT_MS);
  const aiRequestTimeoutMs =
    Number.isInteger(rawTimeout) && rawTimeout >= 5000 && rawTimeout <= 120000 ? rawTimeout : 30000;

  const supabaseUrl = (
    (process.env.VERCEL === '1' && process.env.SUPABASE_URL) ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');

  const supabasePublishableKey = (
    (process.env.VERCEL === '1' && process.env.SUPABASE_PUBLISHABLE_KEY) ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  const configIssues: string[] = [];
  if (RETIRED_GROQ_MODELS.has(requestedGroqModel)) {
    configIssues.push(
      `Configured GROQ_MODEL "${requestedGroqModel}" is retired; using "${groqModel}". Update runtime env.`,
    );
  }
  if (!supabaseUrl || !normalizeOrigin(supabaseUrl)) {
    configIssues.push('VITE_SUPABASE_URL is missing or invalid.');
  }
  if (!supabasePublishableKey) {
    configIssues.push('VITE_SUPABASE_PUBLISHABLE_KEY is not configured.');
  }
  if (
    envAppUrl &&
    envPublicAppUrl &&
    normalizeOrigin(envAppUrl) !== normalizeOrigin(envPublicAppUrl)
  ) {
    configIssues.push(
      `NEXT_PUBLIC_APP_URL (${normalizeOrigin(envPublicAppUrl)}) differs from runtime APP_URL (${normalizeOrigin(envAppUrl)}); using APP_URL for OAuth callbacks.`,
    );
  }
  if (!appOrigin) {
    configIssues.push('APP_URL / NEXT_PUBLIC_APP_URL is missing or invalid.');
  }

  // Security gates: opt-in only via explicit environment flags
  const liveOnboardingEnabled = process.env.ENABLE_LIVE_ONBOARDING === 'true';
  const documentUploadsEnabled = process.env.ENABLE_DOCUMENT_UPLOADS === 'true' &&
    (process.env.VERCEL !== '1' || !!process.env.DOCUMENT_JOB_SIGNING_SECRET?.trim());
  const documentExternalAiEnabled = process.env.DOCUMENT_EXTERNAL_AI_ENABLED === 'true' &&
    process.env.DOCUMENT_EXTERNAL_AI_APPROVED === 'true';
  const groqVisionApproved = documentExternalAiEnabled && process.env.GROQ_VISION_APPROVED === 'true' && !!process.env.GROQ_VISION_MODEL?.trim();
  const extractionPipelineEnabled = process.env.ENABLE_EXTRACTION_PIPELINE === 'true';
  const rawVisionModel = (process.env.GROQ_VISION_MODEL || '').trim();
  const groqVisionModel =
    groqVisionApproved && documentExternalAiEnabled && rawVisionModel ? rawVisionModel : null;
  const rawExtractionModel = (process.env.GROQ_EXTRACTION_MODEL || groqModel || '').trim();
  const groqExtractionModel =
    documentExternalAiEnabled && rawExtractionModel ? rawExtractionModel : null;

  return {
    port,
    nodeEnv,
    appUrl: appOrigin || `http://localhost:${port}`,
    appOrigin,
    supabaseUrl,
    supabasePublishableKey,
    supabasePublishableKeyConfigured: Boolean(supabasePublishableKey),
    groqApiKey,
    groqModel,
    groqFallbackModel,
    groqConfigured: Boolean(groqApiKey),
    aiMaxToolIterations,
    aiRequestTimeoutMs,
    liveOnboardingEnabled,
    documentUploadsEnabled,
    groqVisionApproved,
    groqVisionModel,
    documentExternalAiEnabled,
    groqExtractionModel,
    extractionPipelineEnabled,
    configIssues,
  };
}

export function validateStartup(settings: ServerConfig): void {
  const env = process.env;
  const errors: string[] = [];
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push('PORT (1–65535)');
  if (!['development', 'test', 'production'].includes(settings.nodeEnv)) errors.push('NODE_ENV');
  if (!/^https?:\/\//.test(settings.appOrigin) ||
      (env.APP_URL && env.APP_URL.replace(/\/+$/, '') !== settings.appOrigin)) errors.push('APP_URL (HTTP origin)');
  const preview =
    env.ALLOW_LOCAL_PREVIEW === 'true' ||
    (!settings.supabaseUrl && !settings.supabasePublishableKey && !settings.groqConfigured &&
      !settings.liveOnboardingEnabled && !settings.documentUploadsEnabled && !settings.documentExternalAiEnabled);
  if (preview && (!settings.supabaseUrl || !settings.supabasePublishableKey || !settings.groqConfigured)) {
    console.warn('[config] Starting in preview mode without external Supabase/Groq credentials configured.');
  }
  if (!preview && env.VERCEL !== '1') {
    if (env.VITE_SUPABASE_URL && (env.VITE_SUPABASE_URL.replace(/\/+$/, '') !== settings.supabaseUrl ||
        !/^https?:\/\//.test(settings.supabaseUrl) || normalizeOrigin(settings.supabaseUrl) !== settings.supabaseUrl))
      errors.push('VITE_SUPABASE_URL (must match SSR origin)');
    if (env.VITE_SUPABASE_PUBLISHABLE_KEY && env.VITE_SUPABASE_PUBLISHABLE_KEY !== settings.supabasePublishableKey)
      errors.push('VITE_SUPABASE_PUBLISHABLE_KEY (must match SSR key)');
    if (!settings.supabaseUrl || !settings.supabasePublishableKey) {
      console.warn('[config] Supabase is not configured — auth and database features will be unavailable.');
    }
    if (!settings.groqConfigured) {
      console.warn('[config] GROQ_API_KEY is not configured — AI chat responses will be unavailable.');
    }
  }
  if (settings.groqVisionApproved && !env.GROQ_VISION_MODEL?.trim()) errors.push('GROQ_VISION_MODEL');
  if (settings.documentUploadsEnabled && !env.DOCUMENT_JOB_SIGNING_SECRET?.trim()) errors.push('DOCUMENT_JOB_SIGNING_SECRET');
  if (env.EMBEDDING_API_KEY?.trim() && env.EMBEDDING_PROVIDER?.trim()) {
    if (!['google', 'gemini'].includes(env.EMBEDDING_PROVIDER || '')) errors.push('EMBEDDING_PROVIDER');
    if (env.EMBEDDING_MODEL && env.EMBEDDING_MODEL.replace(/^models\//, '') !== 'gemini-embedding-001') errors.push('EMBEDDING_MODEL');
  }
  if (env.VERCEL !== '1' && !!env.UPSTASH_REDIS_REST_URL !== !!env.UPSTASH_REDIS_REST_TOKEN)
    errors.push('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN');
  if (errors.length) throw new Error('Missing or invalid .env settings: ' + errors.join(', '));
}
