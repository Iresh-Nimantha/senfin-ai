import { incrementRedisRateWindow } from '../redis/client';

interface RateBucket {
  timestamps: number[];
}

const GLOBAL_KEY = '__senfin_rate_limits__';

function getBucketMap(): Map<string, RateBucket> {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_KEY] instanceof Map)) {
    g[GLOBAL_KEY] = new Map<string, RateBucket>();
  }
  return g[GLOBAL_KEY] as Map<string, RateBucket>;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Bounded in-memory sliding-window rate limiter for auth, guest chat, and profile mutations.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now(),
): RateLimitResult {
  const map = getBucketMap();
  // Prevent unbounded memory growth
  if (map.size > 5_000) {
    for (const [k, b] of map.entries()) {
      const active = b.timestamps.filter((t) => nowMs - t < windowMs);
      if (active.length === 0) {
        map.delete(k);
      } else {
        b.timestamps = active;
      }
    }
  }

  const bucket = map.get(key) ?? { timestamps: [] };
  const active = bucket.timestamps.filter((t) => nowMs - t < windowMs);

  if (active.length >= maxRequests) {
    const oldest = active[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (nowMs - oldest)) / 1000));
    map.set(key, { timestamps: active });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(nowMs);
  map.set(key, { timestamps: active });
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Multi-instance distributed rate limiter using Upstash Redis REST when configured,
 * falling back cleanly to the bounded in-memory sliding-window limiter if unavailable.
 */
export async function checkDistributedRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<RateLimitResult & { backend: 'redis' | 'memory' }> {
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
  const redisResult = await incrementRedisRateWindow(key, maxRequests, windowSeconds);
  if (redisResult) {
    return { ...redisResult, backend: 'redis' };
  }
  return { ...checkRateLimit(key, maxRequests, windowMs), backend: 'memory' };
}
