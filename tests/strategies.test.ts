import { describe, expect, it } from 'vitest';
import { METHODOLOGY_VERSION, scoreUniverse } from '@/lib/scoring';
import { BUILT_IN_STRATEGIES, listStrategies, resolveStrategy } from '@/lib/strategies';
import { rankUniverse, selectPicks } from '@/lib/strategy-selection';
import { makeCoin, makeEmptyCoin, makeSparkline } from './fixtures';
import type { StrategyPick } from '@/lib/types';

function project(picks: StrategyPick[]) {
  return picks.map((pick) => ({
    rank: pick.rank,
    coinId: pick.coinId,
    strategyScore: pick.strategyScore,
    confidenceScore: pick.confidenceScore,
    selectionReason: pick.selectionReason,
    keyFactors: pick.keyFactors,
    riskNotes: pick.riskNotes,
  }));
}

describe('strategy engine', () => {
  it('exposes versioned built-in strategies', () => {
    const strategies = listStrategies();
    expect(strategies.length).toBeGreaterThanOrEqual(5);
    for (const strategy of strategies) {
      expect(strategy.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(strategy.name.length).toBeGreaterThan(0);
    }
    expect(BUILT_IN_STRATEGIES.balanced.weights.momentum).toBe(25);
    expect(METHODOLOGY_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('resolves defaults and clamps the selection count to 10–20', () => {
    const balanced = resolveStrategy('balanced');
    expect(balanced.id).toBe('balanced');
    expect(balanced.selectCount).toBe(15);

    expect(resolveStrategy('momentum', { selectCount: 99 }).selectCount).toBe(20);
    expect(resolveStrategy('momentum', { selectCount: 1 }).selectCount).toBe(10);
    expect(resolveStrategy('not-a-strategy').id).toBe('balanced');
  });

  it('applies custom weights for the custom strategy', () => {
    const custom = resolveStrategy('custom', {
      customWeights: {
        momentum: 0,
        relativeVolume: 0,
        trend: 100,
        relativeStrength: 0,
        liquidity: 0,
        volatility: 0,
      },
    });

    expect(custom.id).toBe('custom');
    expect(custom.weights.trend).toBe(100);
    expect(custom.weights.momentum).toBe(0);
  });

  it('ranks the universe deterministically with sequential ranks', () => {
    const scored = scoreUniverse(makeCoinUniverse());
    const strategy = resolveStrategy('balanced');
    const picks = selectPicks(scored, strategy);

    expect(picks.length).toBeGreaterThan(0);
    expect(picks.length).toBeLessThanOrEqual(20);
    picks.forEach((pick, index) => {
      expect(pick.rank).toBe(index + 1);
    });

    const again = selectPicks(scored, strategy);
    expect(project(again)).toEqual(project(picks));
  });

  it('always produces a selection reason and at least two risk notes', () => {
    const scored = scoreUniverse(makeCoinUniverse());
    const strategy = resolveStrategy('trend_rs');
    const picks = selectPicks(scored, strategy);

    for (const pick of picks) {
      expect(pick.selectionReason.length).toBeGreaterThan(20);
      expect(pick.selectionReason).toContain(strategy.name);
      expect(pick.selectionReason).toContain(`v${strategy.version}`);
      expect(pick.riskNotes.length).toBeGreaterThanOrEqual(2);
      expect(pick.riskNotes[pick.riskNotes.length - 1]).toMatch(/not investment advice/i);
      expect(pick.confidenceScore).toBeGreaterThanOrEqual(0);
      expect(pick.confidenceScore).toBeLessThanOrEqual(100);
      expect(pick.keyFactors.length).toBeGreaterThan(0);
      expect(pick.keyFactors.length).toBeLessThanOrEqual(3);
    }
  });

  it('ranks the stronger momentum coin first under the momentum strategy', () => {
    const sharedSparkline = makeSparkline(5);
    const strong = makeCoin(1, {
      id: 'strong',
      symbol: 'str',
      name: 'Strong',
      change24h: 12,
      change7d: 40,
      change30d: 90,
      sparkline7d: sharedSparkline,
    });
    const weak = makeCoin(2, {
      id: 'weak',
      symbol: 'wk',
      name: 'Weak',
      change24h: -8,
      change7d: -20,
      change30d: -35,
      marketCap: strong.marketCap,
      volume24h: strong.volume24h,
      marketCapRank: strong.marketCapRank,
      sparkline7d: sharedSparkline,
    });

    const scored = scoreUniverse([strong, weak]);
    const picks = selectPicks(scored, resolveStrategy('momentum'), { btc: null });

    expect(picks.length).toBeGreaterThanOrEqual(1);
    expect(picks[0]?.coinId).toBe('strong');
  });

  it('excludes coins without enough data coverage from the ranking', () => {
    const healthy = makeCoin(1);
    const empty = makeEmptyCoin();
    const scored = scoreUniverse([healthy, empty]);
    const ranked = rankUniverse(scored, resolveStrategy('balanced'));

    expect(ranked.some((entry) => entry.coin.coin.id === empty.id)).toBe(false);
    expect(ranked.every((entry) => entry.coin.dataQuality !== 'insufficient')).toBe(true);
  });

  it('respects the strategy liquidity floor', () => {
    const thin = makeCoin(1, { id: 'thin', symbol: 'th', volume24h: 100_000, marketCap: 50_000_000 });
    const deep = makeCoin(2, { id: 'deep', symbol: 'dp', volume24h: 900_000_000, marketCap: 50_000_000 });
    const scored = scoreUniverse([thin, deep]);
    const ranked = rankUniverse(scored, resolveStrategy('balanced'));

    expect(ranked.some((entry) => entry.coin.coin.id === 'deep')).toBe(true);
    expect(ranked.some((entry) => entry.coin.coin.id === 'thin')).toBe(false);
  });
});

function makeCoinUniverse() {
  return Array.from({ length: 12 }, (_, index) => makeCoin(index));
}
