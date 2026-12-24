import type { NextFunction, Request, Response } from 'express';

/**
 * Computes baseline HTTP security headers without blocking AI Studio iframe previews or OAuth popups.
 */
export function buildSecurityHeaders(nodeEnv = process.env.NODE_ENV || 'development'): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    'Cross-Origin-Resource-Policy': 'same-site',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  };
  if (nodeEnv === 'production') {
    const frameAncestors = (process.env.CSP_FRAME_ANCESTORS || "'self'").trim() || "'self'";
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    headers['Content-Security-Policy'] = [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      `frame-ancestors ${frameAncestors}`,
      "script-src 'self' 'wasm-unsafe-eval'",
      "worker-src 'self' blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https://*.googleusercontent.com https://lh3.googleusercontent.com https://*.supabase.co",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    ].join('; ');
  }
  return headers;
}

/**
 * Applies baseline security headers without blocking iframe previews in AI Studio.
 */
export function applySecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  const headers = buildSecurityHeaders();
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
  res.removeHeader('X-Powered-By');
  next();
}
