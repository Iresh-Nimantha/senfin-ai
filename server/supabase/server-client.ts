import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Request, Response } from 'express';
import {
  buildIframeSafeCookieOptions,
  parseRequestCookies,
  serializeCookie,
  setOrReplaceSetCookie,
} from '../auth/cookies';
import { getServerConfig } from '../config/env';

/**
 * Server-side Supabase SSR client factory scoped strictly to the caller's cookies
 * using only the publishable key (RLS remains fully enforced).
 */
export function createSupabaseServerClientFromCookies(
  cookieReader: { getAll: () => Array<{ name: string; value: string }> },
  cookieWriter?: (
    cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>,
  ) => void,
): SupabaseClient | null {
  const config = getServerConfig();
  if (!config.supabaseUrl || !config.supabasePublishableKey) {
    return null;
  }

  return createServerClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: false,
      autoRefreshToken: false,
      persistSession: true,
    },
    cookies: {
      getAll() {
        return cookieReader.getAll();
      },
      setAll(cookiesToSet) {
        if (cookieWriter) {
          cookieWriter(
            cookiesToSet.map(({ name, value, options }) => ({
              name,
              value,
              options: options as Record<string, unknown> | undefined,
            })),
          );
        }
      },
    },
  });
}

function normalizeCookieExpires(raw: unknown): Date | undefined {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return undefined;
}

export function createSupabaseExpressClient(req: Request, res: Response): SupabaseClient | null {
  return createSupabaseServerClientFromCookies(
    {
      getAll: () => parseRequestCookies(req.headers.cookie),
    },
    (cookiesToSet) => {
      if (res.headersSent) {
        return;
      }
      for (const cookie of cookiesToSet) {
        const rawMaxAge =
          typeof cookie.options?.maxAge === 'number' ? cookie.options.maxAge : undefined;
        const expires = normalizeCookieExpires(cookie.options?.expires);
        const opts = buildIframeSafeCookieOptions(req, {
          path: typeof cookie.options?.path === 'string' ? cookie.options.path : '/',
          maxAge: rawMaxAge,
          expires,
          httpOnly: true,
        });
        setOrReplaceSetCookie(res, cookie.name, serializeCookie(cookie.name, cookie.value, opts));
      }
    },
  );
}

/**
 * Checks whether the incoming request carries any Supabase auth session cookie
 * (excluding PKCE code-verifier cookies) without exposing cookie values.
 */
export function hasSupabaseSessionCookies(req: Request): boolean {
  const cookies = parseRequestCookies(req.headers.cookie);
  return cookies.some(
    (cookie) =>
      cookie.name.startsWith('sb-') &&
      cookie.name.includes('-auth-token') &&
      !cookie.name.includes('code-verifier') &&
      cookie.value.length > 0,
  );
}

/**
 * Clears all Supabase SSR auth cookies (sb-*) from the caller's browser.
 */
export function clearSupabaseAuthCookies(req: Request, res: Response): void {
  const cookies = parseRequestCookies(req.headers.cookie);
  for (const cookie of cookies) {
    if (cookie.name.startsWith('sb-')) {
      const opts = buildIframeSafeCookieOptions(req, {
        path: '/',
        maxAge: 0,
        expires: new Date(0),
        httpOnly: true,
      });
      setOrReplaceSetCookie(res, cookie.name, serializeCookie(cookie.name, '', opts));
    }
  }
}
