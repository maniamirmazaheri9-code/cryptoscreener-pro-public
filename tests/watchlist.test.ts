import { describe, expect, it } from 'vitest';
import {
  isInWatchlist,
  mergePreferences,
  mergeWatchlists,
  normalizePreferences,
  normalizeWatchlistEntries,
  toggleWatchlistEntry,
} from '@/lib/watchlist';
import { DEFAULT_PREFERENCES, type WatchlistEntry } from '@/lib/types';

const entryA: WatchlistEntry = {
  coinId: 'bitcoin',
  symbol: 'BTC',
  name: 'Bitcoin',
  addedAt: '2024-01-01T00:00:00.000Z',
};
const entryB: WatchlistEntry = {
  coinId: 'ethereum',
  symbol: 'ETH',
  name: 'Ethereum',
  addedAt: '2024-01-02T00:00:00.000Z',
};

describe('dual watchlist storage', () => {
  it('recovers safely from malformed persisted data', () => {
    expect(normalizeWatchlistEntries(null)).toEqual([]);
    expect(normalizeWatchlistEntries('not-an-array')).toEqual([]);
    expect(normalizeWatchlistEntries({ coinId: 'bitcoin' })).toEqual([]);
    expect(normalizeWatchlistEntries([{ nope: true }, 42, null])).toEqual([]);
  });

  it('accepts legacy string ids and rejects duplicates', () => {
    const entries = normalizeWatchlistEntries(['bitcoin', 'bitcoin', 'ethereum']);
    expect(entries.map((entry) => entry.coinId)).toEqual(['bitcoin', 'ethereum']);
  });

  it('toggles entries on and off', () => {
    const added = toggleWatchlistEntry([], { coinId: 'bitcoin', symbol: 'BTC' });
    expect(added).toHaveLength(1);
    expect(isInWatchlist(added, 'bitcoin')).toBe(true);

    const removed = toggleWatchlistEntry(added, { coinId: 'bitcoin' });
    expect(removed).toHaveLength(0);
    expect(isInWatchlist(removed, 'bitcoin')).toBe(false);
  });

  it('merges guest and server lists without duplicates', () => {
    const merged = mergeWatchlists([entryA], [entryA, entryB]);
    expect(merged.map((entry) => entry.coinId)).toEqual(['bitcoin', 'ethereum']);
  });

  it('normalises stored preferences and falls back to defaults', () => {
    expect(normalizePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(normalizePreferences({ selectCount: 999 }).selectCount).toBe(20);
    expect(normalizePreferences({ selectCount: 1 }).selectCount).toBe(10);
    expect(normalizePreferences({ pageSize: 42 }).pageSize).toBe(25);
    expect(normalizePreferences({ strategyId: 'nonsense' }).strategyId).toBe('balanced');
    expect(normalizePreferences({ sortOrder: 'sideways' }).sortOrder).toBe('desc');
    expect(normalizePreferences({ customWeights: { momentum: -50 } }).customWeights.momentum).toBe(0);
  });

  it('merges preference patches and keeps nested weights', () => {
    const merged = mergePreferences(DEFAULT_PREFERENCES, {
      strategyId: 'custom',
      customWeights: { ...DEFAULT_PREFERENCES.customWeights, trend: 80 },
    });
    expect(merged.strategyId).toBe('custom');
    expect(merged.customWeights.trend).toBe(80);
    expect(merged.customWeights.momentum).toBe(DEFAULT_PREFERENCES.customWeights.momentum);
  });
});
