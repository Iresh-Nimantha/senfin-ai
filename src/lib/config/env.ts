/**
 * Public, browser-safe runtime configuration.
 * Server-only secrets (GROQ_API_KEY, privileged Supabase keys) must NEVER be read here.
 */
export interface PublicAppConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseConfigured: boolean;
  appName: string;
  phaseLabel: string;
  liveOnboardingEnabled: boolean;
  documentUploadsEnabled: boolean;
}

export const DEFAULT_SUPABASE_URL = '';

const FORBIDDEN_CLIENT_SECRET_KEYS = [
  'GROQ_API_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'DATABASE_URL',
];

export function isForbiddenClientKey(keyName: string): boolean {
  const normalized = keyName.trim().toUpperCase();
  if (FORBIDDEN_CLIENT_SECRET_KEYS.includes(normalized)) {
    return true;
  }
  return (
    normalized.includes('SERVICE_ROLE') ||
    normalized.endsWith('_SECRET') ||
    normalized.includes('GROQ_API_KEY')
  );
}

export function getPublicAppConfig(): PublicAppConfig {
  const metaEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : {};

  const supabaseUrl = (metaEnv.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
  const supabasePublishableKey = (metaEnv.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();

  return {
    supabaseUrl,
    supabasePublishableKey,
    supabaseConfigured: Boolean(supabaseUrl && supabasePublishableKey),
    appName: 'Senfin AI CDS Onboarding Assistant',
    phaseLabel: 'Phase 01 Preview',
    // Strictly disabled until database security remediation is verified
    liveOnboardingEnabled: false,
    documentUploadsEnabled: false,
  };
}
