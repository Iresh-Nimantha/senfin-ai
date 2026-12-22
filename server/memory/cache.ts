/**
 * Optional Redis-ready TTL cache adapter for non-authoritative private memory/preference reads.
 * Always falls back cleanly to a bounded in-memory TTL store when REDIS_URL is unconfigured.
 * Authoritative persistence always lives in Supabase PostgreSQL.
 */
interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

const DEFAULT_TTL_MS = 120_000; // 2 minutes
const MAX_LOCAL_ENTRIES = 1000;

const localCache = new Map<string, CacheEntry<unknown>>();
const userKeyIndex = new Map<string, Set<string>>();

function getRedisRestConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) {
    return null;
  }
  return { url: url.replace(/\/+$/, ''), token };
}

export function isRedisCacheConfigured(): boolean {
  return Boolean(getRedisRestConfig() || (process.env.REDIS_URL || '').trim());
}

export function buildUserCacheKey(userId: string, namespace: 'memory' | 'preferences' | 'summary' | 'pending_task', suffix = ''): string {
  return suffix ? `senfin:u:${userId}:${namespace}:${suffix}` : `senfin:u:${userId}:${namespace}`;
}

export async function getCachedValue<T>(key: string): Promise<T | null> {
  const entry = localCache.get(key);
  if (entry) {
    if (entry.expiresAtMs > Date.now()) {
      return entry.value as T;
    }
    localCache.delete(key);
  }

  const redis = getRedisRestConfig();
  if (!redis) {
    return null;
  }

  try {
    const resp = await fetch(`${redis.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${redis.token}` },
      signal: AbortSignal.timeout(1500),
    });
    if (!resp.ok) {
      return null;
    }
    const json = (await resp.json()) as { result?: string | null };
    if (!json.result) {
      return null;
    }
    return JSON.parse(json.result) as T;
  } catch {
    return null;
  }
}

export async function setCachedValue<T>(
  userId: string,
  key: string,
  value: T,
  ttlMs = DEFAULT_TTL_MS,
): Promise<void> {
  if (localCache.size >= MAX_LOCAL_ENTRIES) {
    const firstKey = localCache.keys().next().value;
    if (typeof firstKey === 'string') {
      localCache.delete(firstKey);
    }
  }

  localCache.set(key, {
    value,
    expiresAtMs: Date.now() + Math.max(1000, ttlMs),
  });

  let keys = userKeyIndex.get(userId);
  if (!keys) {
    keys = new Set<string>();
    userKeyIndex.set(userId, keys);
  }
  keys.add(key);

  const redis = getRedisRestConfig();
  if (!redis) {
    return;
  }
  try {
    const ttlSeconds = Math.max(1, Math.round(ttlMs / 1000));
    await fetch(`${redis.url}/set/${encodeURIComponent(key)}/${encodeURIComponent(JSON.stringify(value))}/EX/${ttlSeconds}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${redis.token}` },
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // Non-fatal: cache misses simply re-query authoritative Postgres
  }
}

/**
 * Immediately wipes all cached private state for a given userId.
 * Must be called on logout, account switch, memory edit/delete/clear, and profile/preference update.
 */
export async function invalidateUserCaches(userId: string): Promise<void> {
  const keys = userKeyIndex.get(userId);
  if (keys) {
    for (const k of keys) {
      localCache.delete(k);
    }
    userKeyIndex.delete(userId);
  }
  const prefix = `senfin:u:${userId}:`;
  for (const k of Array.from(localCache.keys())) {
    if (k.startsWith(prefix)) {
      localCache.delete(k);
    }
  }

  const redis = getRedisRestConfig();
  if (redis && keys && keys.size > 0) {
    try {
      await Promise.all(
        Array.from(keys).map((k) =>
          fetch(`${redis.url}/del/${encodeURIComponent(k)}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${redis.token}` },
            signal: AbortSignal.timeout(1200),
          }),
        ),
      );
    } catch {
      // Non-fatal
    }
  }
}

export function clearAllLocalCachesForTests(): void {
  localCache.clear();
  userKeyIndex.clear();
}

export function getLocalCacheSizeForTests(): number {
  return localCache.size;
}
