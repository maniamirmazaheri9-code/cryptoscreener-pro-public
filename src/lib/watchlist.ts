import {
  DEFAULT_PREFERENCES,
  preferencesSchema,
  watchlistEntrySchema,
  type Preferences,
  type WatchlistEntry,
  type Weights,
} from '@/lib/types';
import { clamp } from '@/lib/utils';

export const WATCHLIST_STORAGE_KEY = 'csp:watchlist:v1';
export const PREFERENCES_STORAGE_KEY = 'csp:preferences:v1';

/** Tolerant parser: malformed localStorage payloads degrade to an empty list. */
export function normalizeWatchlistEntries(value: unknown): WatchlistEntry[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const entries: WatchlistEntry[] = [];

  for (const raw of value) {
    if (typeof raw === 'string') {
      const coinId = raw.trim();
      if (!coinId || seen.has(coinId)) continue;
      seen.add(coinId);
      entries.push({ coinId, symbol: null, name: null, addedAt: new Date(0).toISOString() });
      continue;
    }
    const parsed = watchlistEntrySchema.safeParse(raw);
    if (!parsed.success) continue;
    if (seen.has(parsed.data.coinId)) continue;
    seen.add(parsed.data.coinId);
    entries.push({
      coinId: parsed.data.coinId,
      symbol: parsed.data.symbol ?? null,
      name: parsed.data.name ?? null,
      addedAt: parsed.data.addedAt,
    });
  }

  return entries;
}

/** Union of lists, preserving the first occurrence (newest first by convention). */
export function mergeWatchlists(...lists: WatchlistEntry[][]): WatchlistEntry[] {
  const seen = new Set<string>();
  const merged: WatchlistEntry[] = [];
  for (const list of lists) {
    for (const entry of list) {
      if (seen.has(entry.coinId)) continue;
      seen.add(entry.coinId);
      merged.push(entry);
    }
  }
  return merged;
}

export function isInWatchlist(entries: WatchlistEntry[], coinId: string): boolean {
  return entries.some((entry) => entry.coinId === coinId);
}

export function toggleWatchlistEntry(
  entries: WatchlistEntry[],
  entry: { coinId: string; symbol?: string | null; name?: string | null },
  now = Date.now(),
): WatchlistEntry[] {
  if (isInWatchlist(entries, entry.coinId)) {
    return entries.filter((item) => item.coinId !== entry.coinId);
  }
  return [
    {
      coinId: entry.coinId,
      symbol: entry.symbol ?? null,
      name: entry.name ?? null,
      addedAt: new Date(now).toISOString(),
    },
    ...entries,
  ];
}

function numberOr(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return clamp(parsed, min, max);
}

function normalizeWeights(value: unknown): Weights {
  const source = (value ?? {}) as Partial<Record<keyof Weights, unknown>>;
  return {
    momentum: numberOr(source.momentum, DEFAULT_PREFERENCES.customWeights.momentum, 0, 100),
    relativeVolume: numberOr(
      source.relativeVolume,
      DEFAULT_PREFERENCES.customWeights.relativeVolume,
      0,
      100,
    ),
    trend: numberOr(source.trend, DEFAULT_PREFERENCES.customWeights.trend, 0, 100),
    relativeStrength: numberOr(
      source.relativeStrength,
      DEFAULT_PREFERENCES.customWeights.relativeStrength,
      0,
      100,
    ),
    liquidity: numberOr(source.liquidity, DEFAULT_PREFERENCES.customWeights.liquidity, 0, 100),
    volatility: numberOr(source.volatility, DEFAULT_PREFERENCES.customWeights.volatility, 0, 100),
  };
}

/** Tolerant parser for stored preferences — every field falls back to a default. */
export function normalizePreferences(value: unknown): Preferences {
  if (value === null || typeof value !== 'object') return { ...DEFAULT_PREFERENCES };
  const source = value as Record<string, unknown>;

  const pageSizeRaw = Number(source.pageSize);
  const pageSize: Preferences['pageSize'] =
    pageSizeRaw === 10 || pageSizeRaw === 25 || pageSizeRaw === 50 || pageSizeRaw === 100
      ? pageSizeRaw
      : DEFAULT_PREFERENCES.pageSize;

  const strategyIdRaw = typeof source.strategyId === 'string' ? source.strategyId : '';
  const strategyId: Preferences['strategyId'] =
    strategyIdRaw === 'balanced' ||
    strategyIdRaw === 'momentum' ||
    strategyIdRaw === 'trend_rs' ||
    strategyIdRaw === 'high_score_liquidity' ||
    strategyIdRaw === 'custom'
      ? strategyIdRaw
      : DEFAULT_PREFERENCES.strategyId;

  const candidate: Preferences = {
    strategyId,
    selectCount: Math.round(
      numberOr(source.selectCount, DEFAULT_PREFERENCES.selectCount, 10, 20),
    ),
    customWeights: normalizeWeights(source.customWeights),
    aiEnabled: typeof source.aiEnabled === 'boolean' ? source.aiEnabled : false,
    minScore: numberOr(source.minScore, DEFAULT_PREFERENCES.minScore, 0, 100),
    minVolumeUsd: numberOr(source.minVolumeUsd, DEFAULT_PREFERENCES.minVolumeUsd, 0, 1e12),
    pageSize,
    sortKey: typeof source.sortKey === 'string' && source.sortKey ? source.sortKey : 'score',
    sortOrder: source.sortOrder === 'asc' ? 'asc' : 'desc',
  };

  const parsed = preferencesSchema.safeParse(candidate);
  return parsed.success ? parsed.data : { ...DEFAULT_PREFERENCES };
}

export function mergePreferences(base: Preferences, patch: Partial<Preferences>): Preferences {
  return normalizePreferences({
    ...base,
    ...patch,
    customWeights: { ...base.customWeights, ...(patch.customWeights ?? {}) },
  });
}
