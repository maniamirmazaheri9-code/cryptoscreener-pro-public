import { describe, expect, it } from 'vitest';
import {
  applyWeights,
  BASE_WEIGHTS,
  computeFactors,
  coverageOf,
  findBenchmark,
  MIN_COVERAGE,
  scoreCoin,
  scoreUniverse,
  weightedScore,
} from '@/lib/scoring';
import { makeCoin, makeEmptyCoin, makeUniverse } from './fixtures';

describe('scoring engine', () => {
  it('scores every factor of a complete coin and normalises weights to 1', () => {
    const universe = makeUniverse(6);
    const scored = scoreUniverse(universe);
    const bitcoin = scored.find((entry) => entry.coin.id === 'bitcoin');

    expect(bitcoin).toBeDefined();
    expect(bitcoin?.score).not.toBeNull();
    expect(bitcoin?.score).toBeGreaterThanOrEqual(0);
    expect(bitcoin?.score).toBeLessThanOrEqual(100);

    const available = bitcoin?.factors.filter((factor) => factor.available) ?? [];
    expect(available.length).toBe(6);

    const weightSum = bitcoin?.factors.reduce((sum, factor) => sum + factor.weight, 0) ?? 0;
    expect(weightSum).toBeCloseTo(1, 4);
    expect(bitcoin?.coverage).toBeCloseTo(1, 2);
    expect(bitcoin?.dataQuality).toBe('good');
  });

  it('keeps the configured default weights and reports base weights that sum to 1', () => {
    const total = Object.values(BASE_WEIGHTS).reduce((sum, value) => sum + value, 0);
    expect(total).toBe(100);

    const coin = makeCoin(1);
    const universe = makeUniverse(6);
    const btc = findBenchmark(universe);
    const factors = applyWeights(computeFactors(coin, btc, {
      turnoverSorted: [0.01, 0.05, 0.1],
      logVolumeSorted: [5, 6, 7],
      size: 3,
    }), BASE_WEIGHTS);

    const baseSum = factors.reduce((sum, factor) => sum + factor.baseWeight, 0);
    expect(baseSum).toBeCloseTo(1, 4);
  });

  it('excludes unavailable factors instead of treating them as zero', () => {
    const withHistory = makeCoin(0);
    const withoutHistory = makeCoin(1, {
      sparkline7d: null,
      id: 'no-history',
      symbol: 'nh',
    });

    const scored = scoreUniverse([withHistory, withoutHistory]);
    const target = scored.find((entry) => entry.coin.id === 'no-history');

    expect(target).toBeDefined();
    const trend = target?.factors.find((factor) => factor.key === 'trend');
    const volatility = target?.factors.find((factor) => factor.key === 'volatility');

    expect(trend?.available).toBe(false);
    expect(trend?.score).toBeNull();
    expect(trend?.weight).toBe(0);
    expect(trend?.explanation).toMatch(/hourly price points/i);
    expect(volatility?.available).toBe(false);
    expect(target?.coverage).toBeCloseTo(0.75, 2);
    expect(target?.score).not.toBeNull();
  });

  it('returns a null score and insufficient quality when nothing can be evaluated', () => {
    const empty = makeEmptyCoin();
    const scored = scoreCoin(empty, null, {
      turnoverSorted: [],
      logVolumeSorted: [],
      size: 0,
    });

    expect(scored.score).toBeNull();
    expect(scored.coverage).toBe(0);
    expect(scored.dataQuality).toBe('insufficient');
    expect(scored.warnings.length).toBeGreaterThan(0);
    expect(coverageOf(scored.factors)).toBe(0);
    expect(weightedScore(scored.factors)).toBeNull();
    expect(scored.confidence).toBeLessThan(60);
  });

  it('flags insufficient coverage below the minimum threshold', () => {
    const sparse = makeCoin(2, {
      id: 'sparse',
      symbol: 'sp',
      sparkline7d: null,
      change7d: null,
      change30d: null,
      change24h: null,
      marketCap: null,
    });

    const scored = scoreCoin(sparse, null, {
      turnoverSorted: [0.02],
      logVolumeSorted: [6],
      size: 1,
    });

    expect(scored.coverage).toBeLessThan(MIN_COVERAGE);
    expect(scored.dataQuality).toBe('insufficient');
    expect(scored.warnings.join(' ')).toMatch(/Limited data coverage/i);
  });

  it('penalises high realised volatility', () => {
    const calmPrices = Array.from({ length: 168 }, (_, index) => 100 + Math.sin(index) * 0.05);
    const wildPrices = Array.from(
      { length: 168 },
      (_, index) => 100 * (1 + (index % 2 === 0 ? 0.09 : -0.09)),
    );

    const calm = makeCoin(3, { id: 'calm', symbol: 'clm', sparkline7d: calmPrices });
    const wild = makeCoin(4, { id: 'wild', symbol: 'wld', sparkline7d: wildPrices });

    const scored = scoreUniverse([calm, wild], { now: Date.now() });
    const calmScore =
      scored.find((entry) => entry.coin.id === 'calm')?.factors.find((f) => f.key === 'volatility')
        ?.score ?? null;
    const wildScore =
      scored.find((entry) => entry.coin.id === 'wild')?.factors.find((f) => f.key === 'volatility')
        ?.score ?? null;

    expect(calmScore).not.toBeNull();
    expect(wildScore).not.toBeNull();
    expect(calmScore as number).toBeGreaterThan(wildScore as number);
  });

  it('orders the universe from the highest score to the lowest', () => {
    const scored = scoreUniverse(makeUniverse(10));
    const values = scored.map((entry) => entry.score ?? -1);
    const sorted = [...values].sort((a, b) => b - a);
    expect(values).toEqual(sorted);
  });

  it('keeps confidence inside 0–100 and reacts to stale data', () => {
    const fresh = makeCoin(5, { id: 'fresh', symbol: 'fr' });
    const stale = makeCoin(6, {
      id: 'stale',
      symbol: 'st',
      lastUpdated: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });

    const scored = scoreUniverse([fresh, stale]);
    const freshEntry = scored.find((entry) => entry.coin.id === 'fresh');
    const staleEntry = scored.find((entry) => entry.coin.id === 'stale');

    expect(freshEntry?.confidence).toBeGreaterThanOrEqual(0);
    expect(freshEntry?.confidence).toBeLessThanOrEqual(100);
    expect(freshEntry?.confidence).toBeGreaterThan(staleEntry?.confidence ?? 0);
    expect(staleEntry?.warnings.join(' ')).toContain('minutes old');
  });

  it('uses bitcoin as the relative-strength benchmark', () => {
    const universe = makeUniverse(4);
    const benchmark = findBenchmark(universe);
    expect(benchmark?.id).toBe('bitcoin');

    const scored = scoreUniverse(universe);
    const btcEntry = scored.find((entry) => entry.coin.id === 'bitcoin');
    const rsFactor = btcEntry?.factors.find((factor) => factor.key === 'relativeStrength');
    expect(rsFactor?.available).toBe(true);
    expect(rsFactor?.score).toBe(50);
  });

  it('compares relative strength over a shared horizon instead of mixing 7d and 30d', () => {
    const bitcoin = makeCoin(0, { change7d: null, change30d: 2 });
    const altcoin = makeCoin(1, { change7d: 10, change30d: 5 });
    const scored = scoreUniverse([bitcoin, altcoin]);
    const factor = scored.find((entry) => entry.coin.id === altcoin.id)?.factors.find(
      (entry) => entry.key === 'relativeStrength',
    );

    expect(factor?.available).toBe(true);
    expect(factor?.rawValue).toBe(3);
    expect(factor?.explanation).toContain('over 30d');
  });
});
