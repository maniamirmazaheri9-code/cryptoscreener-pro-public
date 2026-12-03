import type { CacheMeta } from '@/lib/types';
import { round } from '@/lib/utils';

export interface CacheEntry<T> {
  value: T;
  storedAt: number;
  source: string;
}

/**
 * Replaceable cache interface. The default implementation is in-memory; a Redis
 * implementation only has to satisfy the same four methods and can be plugged in
 * through `setCacheStore`.
 */
export interface CacheStore {
  get<T>(key: string): Promise<CacheEntry<T> | undefined>;
  set<T>(key: string, value: T, source: string): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
  size(): number;
}

const MAX_ENTRIES = 400;

export class MemoryCacheStore implements CacheStore {
  private readonly entries = new Map<string, CacheEntry<unknown>>();

  async get<T>(key: string): Promise<CacheEntry<T> | undefined> {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    return entry as CacheEntry<T>;
  }

  async set<T>(key: string, value: T, source: string): Promise<void> {
    if (this.entries.size >= MAX_ENTRIES) {
      const oldest = this.entries.keys().next();
      if (!oldest.done) this.entries.delete(oldest.value);
    }
    this.entries.set(key, { value, storedAt: Date.now(), source });
  }

  async delete(key: string): Promise<void> {
    this.entries.delete(key);
  }

  async clear(): Promise<void> {
    this.entries.clear();
  }

  size(): number {
    return this.entries.size;
  }
}

/**
 * Singleton kept on `globalThis` so that HMR in development (and repeated module
 * evaluation in a serverless runtime) does not create a fresh, empty cache.
 */
const globalForCache = globalThis as unknown as {
  __cspCacheStore?: CacheStore;
  __cspInflight?: Map<string, Promise<unknown>>;
};

if (!globalForCache.__cspCacheStore) {
  globalForCache.__cspCacheStore = new MemoryCacheStore();
}
if (!globalForCache.__cspInflight) {
  globalForCache.__cspInflight = new Map<string, Promise<unknown>>();
}

const inflight = globalForCache.__cspInflight;

export function getCacheStore(): CacheStore {
  return globalForCache.__cspCacheStore as CacheStore;
}

export function setCacheStore(store: CacheStore): void {
  globalForCache.__cspCacheStore = store;
}

export interface CachedOutcome<T> {
  value: T;
  source: string;
  meta: CacheMeta;
}

export interface WithCacheOptions<T> {
  key: string;
  ttlSeconds: number;
  maxStaleSeconds: number;
  loader: () => Promise<{ value: T; source: string }>;
  store?: CacheStore;
}

function buildMeta(params: {
  hit: boolean;
  stale: boolean;
  storedAt: number;
  ttlSeconds: number;
  source: string;
}): CacheMeta {
  const ageSeconds = Math.max(0, (Date.now() - params.storedAt) / 1000);
  return {
    hit: params.hit,
    stale: params.stale,
    ageSeconds: round(ageSeconds, 1),
    ttlSeconds: params.ttlSeconds,
    fetchedAt: new Date(params.storedAt).toISOString(),
    source: params.source,
  };
}

/**
 * Read-through cache with request de-duplication, error-aware stale fallback and
 * a hard ceiling on how old stale data may be.
 */
export async function withCache<T>(options: WithCacheOptions<T>): Promise<CachedOutcome<T>> {
  const { key, ttlSeconds, maxStaleSeconds, loader } = options;
  const store = options.store ?? getCacheStore();

  const existing = await store.get<T>(key).catch(() => undefined);
  if (existing) {
    const ageSeconds = (Date.now() - existing.storedAt) / 1000;
    if (ageSeconds < ttlSeconds) {
      return {
        value: existing.value,
        source: existing.source,
        meta: buildMeta({
          hit: true,
          stale: false,
          storedAt: existing.storedAt,
          ttlSeconds,
          source: existing.source,
        }),
      };
    }
  }

  const pending = inflight.get(key) as Promise<CachedOutcome<T>> | undefined;
  if (pending) return pending;

  const promise = (async (): Promise<CachedOutcome<T>> => {
    try {
      const loaded = await loader();
      await store.set(key, loaded.value, loaded.source);
      return {
        value: loaded.value,
        source: loaded.source,
        meta: buildMeta({
          hit: false,
          stale: false,
          storedAt: Date.now(),
          ttlSeconds,
          source: loaded.source,
        }),
      };
    } catch (error) {
      if (existing) {
        const ageSeconds = (Date.now() - existing.storedAt) / 1000;
        if (ageSeconds <= maxStaleSeconds) {
          return {
            value: existing.value,
            source: existing.source,
            meta: buildMeta({
              hit: true,
              stale: true,
              storedAt: existing.storedAt,
              ttlSeconds,
              source: existing.source,
            }),
          };
        }
      }
      throw error;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise as Promise<CachedOutcome<unknown>>);
  return promise;
}

/** Clears every entry — used by tests and by the /api/health?reset=1 hook. */
export async function resetCache(): Promise<void> {
  inflight.clear();
  await getCacheStore().clear();
}
