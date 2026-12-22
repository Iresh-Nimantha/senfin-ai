/**
 * Upstash Redis REST client for distributed caching and rate limiting.
 * NOTE: REST connectivity provides caching and rate-limiting only — it is NOT a durable background job queue.
 * Authoritative application data remains strictly in Supabase PostgreSQL.
 */
export interface RedisRestConfig {
  url: string;
  token: string;
}

export interface RedisPingResult {
  configured: boolean;
  reachable: boolean;
  latencyMs: number | null;
  error?: string;
  durableQueueImplemented: false;
}

export function getRedisRestConfig(env: NodeJS.ProcessEnv = process.env): RedisRestConfig | null {
  const url = (env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) return null;
  return { url, token };
}

export async function pingRedisRest(timeoutMs = 2000): Promise<RedisPingResult> {
  const cfg = getRedisRestConfig();
  if (!cfg) {
    return {
      configured: false,
      reachable: false,
      latencyMs: null,
      error: 'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not configured.',
      durableQueueImplemented: false,
    };
  }
  const started = Date.now();
  try {
    const resp = await fetch(`${cfg.url}/ping`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) {
      return {
        configured: true,
        reachable: false,
        latencyMs: Date.now() - started,
        error: `Redis REST endpoint returned HTTP ${resp.status}.`,
        durableQueueImplemented: false,
      };
    }
    const json = (await resp.json()) as { result?: string };
    return {
      configured: true,
      reachable: json.result === 'PONG',
      latencyMs: Date.now() - started,
      durableQueueImplemented: false,
    };
  } catch {
    return {
      configured: true,
      reachable: false,
      latencyMs: Date.now() - started,
      error: 'Redis REST endpoint unreachable or timed out.',
      durableQueueImplemented: false,
    };
  }
}

/**
 * Atomic pipeline fixed-window counter on Upstash Redis REST.
 * Returns null if Redis is unconfigured or fails so caller can fall back to local limiter safely.
 */
export async function incrementRedisRateWindow(
  key: string,
  maxRequests: number,
  windowSeconds: number,
  timeoutMs = 1200,
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number } | null> {
  const cfg = getRedisRestConfig();
  if (!cfg) return null;

  const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
  const redisKey = `senfin:rl:${key}:${bucket}`;
  try {
    const resp = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, String(windowSeconds + 5), 'NX'],
      ]),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) return null;
    const results = (await resp.json()) as Array<{ result?: number }>;
    const count = Number(results?.[0]?.result ?? 0);
    if (!Number.isFinite(count) || count <= 0) return null;
    const allowed = count <= maxRequests;
    const remaining = Math.max(0, maxRequests - count);
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, windowSeconds - (Math.floor(Date.now() / 1000) % windowSeconds));
    return { allowed, remaining, retryAfterSeconds };
  } catch {
    return null;
  }
}
