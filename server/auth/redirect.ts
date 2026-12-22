import { getServerConfig } from '../config/env';

/**
 * Validates redirect targets to prevent open-redirect vulnerabilities.
 * Only relative same-origin paths starting with a single '/' are accepted.
 */
export function validateSafeRedirectPath(rawPath: unknown): string {
  if (typeof rawPath !== 'string') {
    return '/';
  }
  const trimmed = rawPath.trim();
  if (!trimmed || !trimmed.startsWith('/')) {
    return '/';
  }
  // Reject protocol-relative URLs (//evil.com) and backslash bypasses (/\evil.com)
  if (trimmed.startsWith('//') || trimmed.includes('\\') || /[\r\n\t]/.test(trimmed)) {
    return '/';
  }
  // Reject control characters or encoded scheme tricks
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed.slice(1))) {
    return '/';
  }
  try {
    const parsed = new URL(trimmed, 'http://local.invalid');
    if (parsed.origin !== 'http://local.invalid') {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

const AI_STUDIO_PREVIEW_RE = /^https:\/\/(ais-(?:dev|pre)-)([a-z0-9-]+)\.([a-z0-9-]+)\.run\.app$/i;

/**
 * Returns the exact trusted origins derived strictly from the configured APP_URL:
 * - APP_URL itself
 * - Its matching sibling ais-dev- / ais-pre- preview host (same app hash & region)
 * Never trusts aistudio.google.com or arbitrary hosts.
 */
export function getAllowedAppOrigins(appOrigin?: string): Set<string> {
  const base = appOrigin ?? getServerConfig().appOrigin;
  const allowed = new Set<string>();
  if (!base) {
    return allowed;
  }
  allowed.add(base);
  const match = AI_STUDIO_PREVIEW_RE.exec(base);
  if (match) {
    const [, prefix, suffix, region] = match;
    const siblingPrefix = prefix.toLowerCase() === 'ais-dev-' ? 'ais-pre-' : 'ais-dev-';
    allowed.add(`https://${siblingPrefix}${suffix}.${region}.run.app`);
  }
  return allowed;
}

/**
 * Resolves the actual trusted application origin for the current request,
 * falling back to configured APP_URL. Never trusts arbitrary Host headers
 * or the Google AI Studio editor origin.
 */
export function resolveTrustedAppOrigin(req?: {
  headers?: Record<string, string | string[] | undefined>;
}): string {
  const config = getServerConfig();
  const allowed = getAllowedAppOrigins(config.appOrigin);

  if (req?.headers) {
    const originHeader = Array.isArray(req.headers.origin)
      ? req.headers.origin[0]
      : req.headers.origin;
    if (originHeader && typeof originHeader === 'string') {
      try {
        const candidate = new URL(originHeader).origin;
        if (allowed.has(candidate)) {
          return candidate;
        }
        if (
          config.nodeEnv !== 'production' &&
          (candidate === `http://localhost:${config.port}` ||
            candidate === `http://127.0.0.1:${config.port}`)
        ) {
          return candidate;
        }
      } catch {
        // Ignore malformed Origin header
      }
    }

    const refererHeader = Array.isArray(req.headers.referer)
      ? req.headers.referer[0]
      : req.headers.referer;
    if (refererHeader && typeof refererHeader === 'string') {
      try {
        const candidate = new URL(refererHeader).origin;
        if (allowed.has(candidate)) {
          return candidate;
        }
      } catch {
        // Ignore malformed Referer header
      }
    }
  }

  return config.appUrl.replace(/\/+$/, '');
}

export function getOAuthCallbackUrl(req?: {
  headers?: Record<string, string | string[] | undefined>;
}): string {
  const origin = resolveTrustedAppOrigin(req).replace(/\/+$/, '');
  return `${origin}/auth/callback`;
}

/**
 * CSRF Origin validation for cookie-authenticated mutations.
 * Permits exact APP_URL origin (and its matching ais-dev/ais-pre sibling),
 * plus exact localhost dev origin when not in production.
 */
export function isTrustedMutationOrigin(
  originHeader: string | undefined,
  options?: { allowedOrigin?: string; nodeEnv?: string; port?: number },
): boolean {
  const config = getServerConfig();
  const allowedOrigin = options?.allowedOrigin ?? config.appOrigin;
  const nodeEnv = options?.nodeEnv ?? config.nodeEnv;
  const port = options?.port ?? config.port;

  if (!originHeader || typeof originHeader !== 'string') {
    return false;
  }

  let parsedOrigin = '';
  try {
    parsedOrigin = new URL(originHeader).origin;
  } catch {
    return false;
  }

  const allowedSet = getAllowedAppOrigins(allowedOrigin);
  if (allowedSet.has(parsedOrigin)) {
    return true;
  }

  if (nodeEnv !== 'production') {
    const localHttp = `http://localhost:${port}`;
    const localLoopback = `http://127.0.0.1:${port}`;
    if (parsedOrigin === localHttp || parsedOrigin === localLoopback) {
      return true;
    }
  }

  return false;
}

