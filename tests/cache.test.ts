import { describe, expect, it, vi } from 'vitest';
import { MemoryCacheStore, withCache, type CacheEntry, type CacheStore } from '@/lib/cache';

class SeedableStore implements CacheStore {
  private readonly entries = new Map<string, CacheEntry<unknown>>();

  constructor(seed?: { key: string; value: unknown; storedAt: number; source?: string }) {
    if (seed) {
      this.entries.set(seed.key, {
        value: seed.value,
        storedAt: seed.storedAt,
        source: seed.source ?? 'seed',
      });
    }
  }

  async get<T>(key: string): Promise<CacheEntry<T> | undefined> {
    return this.entries.get(key) as CacheEntry<T> | undefined;
  }

  async set<T>(key: string, value: T, source: string): Promise<void> {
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

describe('cache', () => {
  it('stores and retrieves values', async () => {
    const store = new MemoryCacheStore();
    await store.set('key', { hello: 'world' }, 'test');
    const entry = await store.get<{ hello: string }>('key');
    expect(entry?.value.hello).toBe('world');
    expect(entry?.source).toBe('test');
    expect(store.size()).toBe(1);
  });

  it('serves a fresh hit without calling the loader twice', async () => {
    const store = new SeedableStore();
    const loader = vi.fn(async () => ({ value: { n: 1 }, source: 'unit' }));

    const first = await withCache({
      key: 'fresh-1',
      ttlSeconds: 60,
      maxStaleSeconds: 900,
      loader,
      store,
    });
    const second = await withCache({
      key: 'fresh-1',
      ttlSeconds: 60,
      maxStaleSeconds: 900,
      loader,
      store,
    });

    expect(loader).toHaveBeenCalledTimes(1);
    expect(first.meta.hit).toBe(false);
    expect(first.meta.stale).toBe(false);
    expect(second.meta.hit).toBe(true);
    expect(second.meta.stale).toBe(false);
    expect(second.value.n).toBe(1);
  });

  it('falls back to stale data when the upstream fails inside the window', async () => {
    const store = new SeedableStore({
      key: 'stale-ok',
      value: { n: 7 },
      storedAt: Date.now() - 120_000,
    });

    const outcome = await withCache<{ n: number }>({
      key: 'stale-ok',
      ttlSeconds: 60,
      maxStaleSeconds: 900,
      loader: async () => {
        throw new Error('upstream down');
      },
      store,
    });

    expect(outcome.meta.stale).toBe(true);
    expect(outcome.value.n).toBe(7);
    expect(outcome.meta.ageSeconds).toBeGreaterThanOrEqual(119);
  });

  it('never serves data older than the stale ceiling', async () => {
    const store = new SeedableStore({
      key: 'stale-too-old',
      value: { n: 7 },
      storedAt: Date.now() - 1_000_000,
    });

    await expect(
      withCache<{ n: number }>({
        key: 'stale-too-old',
        ttlSeconds: 60,
        maxStaleSeconds: 900,
        loader: async () => {
          throw new Error('upstream down');
        },
        store,
      }),
    ).rejects.toThrow('upstream down');
  });

  it('deduplicates concurrent loaders for the same key', async () => {
    const store = new SeedableStore();
    const loader = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { value: { n: 42 }, source: 'unit' };
    });

    const options = {
      key: 'dedupe-1',
      ttlSeconds: 60,
      maxStaleSeconds: 900,
      loader,
      store,
    };

    const [a, b] = await Promise.all([withCache(options), withCache(options)]);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(a.value.n).toBe(42);
    expect(b.value.n).toBe(42);
  });
});
