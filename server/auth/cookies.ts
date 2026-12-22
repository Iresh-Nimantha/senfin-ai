import type { Request, Response } from 'express';
import { getServerConfig } from '../config/env';

export interface ParsedCookie {
  name: string;
  value: string;
}

export interface CookieOptionsInput {
  maxAge?: number;
  expires?: Date;
  path?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'lax' | 'strict' | 'none' | boolean;
}

export function parseRequestCookies(cookieHeader: string | undefined): ParsedCookie[] {
  if (!cookieHeader) {
    return [];
  }
  const cookies: ParsedCookie[] = [];
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) {
      continue;
    }
    const name = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!name) {
      continue;
    }
    try {
      cookies.push({ name, value: decodeURIComponent(rawValue) });
    } catch {
      cookies.push({ name, value: rawValue });
    }
  }
  return cookies;
}

export function getCookieValue(req: Request, name: string): string | null {
  const cookies = parseRequestCookies(req.headers.cookie);
  const match = cookies.find((c) => c.name === name);
  return match ? match.value : null;
}

/**
 * Determines whether the request runs over HTTPS (directly or behind Nginx TLS proxy).
 * Local plain-HTTP development falls back to non-Secure cookies so browsers persist them.
 */
export function isSecureRequestContext(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto === 'https' || req.secure) {
    return true;
  }
  const { appUrl } = getServerConfig();
  return appUrl.startsWith('https://') && !String(req.headers.host || '').startsWith('localhost');
}

export function serializeCookie(
  name: string,
  value: string,
  options: CookieOptionsInput = {},
): string {
  const segments = [`${name}=${encodeURIComponent(value)}`];
  segments.push(`Path=${options.path || '/'}`);

  if (typeof options.maxAge === 'number') {
    segments.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  }
  if (options.expires) {
    segments.push(`Expires=${options.expires.toUTCString()}`);
  }
  if (options.httpOnly !== false) {
    segments.push('HttpOnly');
  }
  if (options.secure) {
    segments.push('Secure');
  }
  if (options.sameSite === 'none') {
    segments.push('SameSite=None');
  } else if (options.sameSite === 'strict') {
    segments.push('SameSite=Strict');
  } else {
    segments.push('SameSite=Lax');
  }

  return segments.join('; ');
}

export function appendSetCookie(res: Response, serializedCookie: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [serializedCookie]);
    return;
  }
  if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), serializedCookie]);
    return;
  }
  res.setHeader('Set-Cookie', [String(existing), serializedCookie]);
}

/**
 * Replaces any prior Set-Cookie entry for the same cookie name in the current response,
 * preventing stale duplicate cookie chunks when auth state updates multiple times in one request.
 */
export function setOrReplaceSetCookie(res: Response, cookieName: string, serializedCookie: string): void {
  const prefix = `${cookieName}=`;
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [serializedCookie]);
    return;
  }
  const list = Array.isArray(existing) ? existing.map(String) : [String(existing)];
  const filtered = list.filter((entry) => !entry.startsWith(prefix));
  filtered.push(serializedCookie);
  res.setHeader('Set-Cookie', filtered);
}

/**
 * Builds consistent first-party HttpOnly cookie attributes for server-managed
 * PKCE OAuth and session persistence. SameSite=Lax + Secure is sent on top-level
 * Google/Supabase OAuth GET redirects and same-origin API requests across all
 * browsers without being dropped by third-party cookie restrictions.
 */
export function buildIframeSafeCookieOptions(
  req: Request,
  overrides: Partial<CookieOptionsInput> = {},
): CookieOptionsInput {
  const secure = isSecureRequestContext(req);
  return {
    path: '/',
    httpOnly: true,
    secure,
    sameSite: 'lax',
    ...overrides,
  };
}
