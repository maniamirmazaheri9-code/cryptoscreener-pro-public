import { describe, expect, it } from 'vitest';
import { buildDeterministicAnalysis } from '@/lib/ai';
import { unavailableHeatmap, unavailableNetFlow, unavailableWhaleTrades } from '@/lib/binance';
import { buildUniverseStats, findBenchmark, scoreCoin, scoreUniverse } from '@/lib/scoring';
import { resolveStrategy } from '@/lib/strategies';
import { selectPicks } from '@/lib/strategy-selection';
import {
  coinSchema,
  DEFAULT_PREFERENCES,
  liquidationHeatmapSchema,
  netFlowResultSchema,
  preferencesSchema,
  scoredCoinSchema,
  strategyPickSchema,
  whaleTradesResultSchema,
  watchlistEntrySchema,
} from '@/lib/types';
import { makeUniverse } from './fixtures';

describe('API contracts (Zod)', () => {
  it('validates normalised coins', () => {
    for (const coin of makeUniverse(4)) {
      const parsed = coinSchema.safeParse(coin);
      expect(parsed.success).toBe(true);
    }
  });

  it('validates scored coins', () => {
    for (const entry of scoreUniverse(makeUniverse(6))) {
      const parsed = scoredCoinSchema.safeParse(entry);
      expect(parsed.success).toBe(true);
    }
  });

  it('validates strategy picks', () => {
    const scored = scoreUniverse(makeUniverse(8));
    const picks = selectPicks(scored, resolveStrategy('balanced'));
    expect(picks.length).toBeGreaterThan(0);

    for (const pick of picks) {
      const parsed = strategyPickSchema.safeParse(pick);
      expect(parsed.success).toBe(true);
    }
  });

  it('validates unavailable exchange payloads', () => {
    expect(netFlowResultSchema.safeParse(unavailableNetFlow(null, null, '24h', 'n/a')).success).toBe(
      true,
    );
    expect(
      whaleTradesResultSchema.safeParse(unavailableWhaleTrades(null, null, 'n/a')).success,
    ).toBe(true);
    expect(liquidationHeatmapSchema.safeParse(unavailableHeatmap(null, null, 'n/a')).success).toBe(
      true,
    );
  });

  it('validates preferences and watchlist entries', () => {
    expect(preferencesSchema.safeParse(DEFAULT_PREFERENCES).success).toBe(true);
    expect(preferencesSchema.safeParse({ ...DEFAULT_PREFERENCES, selectCount: 99 }).success).toBe(
      false,
    );
    expect(
      watchlistEntrySchema.safeParse({ coinId: 'bitcoin', addedAt: new Date().toISOString() })
        .success,
    ).toBe(true);
    expect(watchlistEntrySchema.safeParse({ coinId: '', addedAt: 'now' }).success).toBe(false);
  });
});

describe('AI fallback text', () => {
  it('is deterministic, data-only and always disclaims advice', () => {
    const universe = makeUniverse(5);
    const scored = scoreUniverse(universe);
    const target = scored[0];
    const stats = buildUniverseStats(universe);
    const direct = scoreCoin(target.coin, findBenchmark(universe), stats);

    const first = buildDeterministicAnalysis({ scored: target, pick: null });
    const second = buildDeterministicAnalysis({ scored: direct, pick: null });

    expect(first.length).toBeGreaterThan(80);
    expect(first).toMatch(/not investment advice/i);
    expect(first).toContain(target.coin.name);
    expect(second).toContain(direct.coin.name);
  });
});
