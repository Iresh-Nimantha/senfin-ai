import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPublicAppConfig } from '@/src/lib/config/env';

let browserClient: SupabaseClient | null = null;

/**
 * Creates a browser-safe Supabase client using only the public URL and publishable key.
 * Returns null cleanly when the publishable key has not been configured yet.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  const config = getPublicAppConfig();
  if (!config.supabaseConfigured) {
    return null;
  }
  if (!browserClient) {
    browserClient = createBrowserClient(
      config.supabaseUrl,
      config.supabasePublishableKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );
  }
  return browserClient;
}
