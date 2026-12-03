import { describe, expect, it } from 'vitest';
import { buildLiquidationLevels, parseKlines, unavailableNetFlow, unavailableWhaleTrades } from '@/lib/binance';

const RAW_KLINE = [
  1_700_000_000_000,
  '100.5',
  '104.2',
  '99.1',
  '103.4',
  '1250.5',
  1_700_003_599_999,
  '128000.75',
  420,
  '700.25',
  '71680.5',
  '0',
];

function makeKlines(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const base = 100 + index;
    return {
      openTime: 1_700_000_000_000 + index * 3_600_000,
      open: base,
      high: base * 1.01,
      low: base * 0.99,
      close: base * 1.002,
      volume: 100,
      quoteVolume: 10_000,
      trades: 50,
      takerBuyBase: 60,
      takerBuyQuote: 6_000,
    };
  });
}

describe('binance parsing and liquidation estimate', () => {
  it('parses klines from the raw string payload', () => {
    const klines = parseKlines([RAW_KLINE, ['bad-row']]);
    expect(klines).toHaveLength(1);

    const [kline] = klines;
    expect(kline.close).toBeCloseTo(103.4, 6);
    expect(kline.quoteVolume).toBeCloseTo(128000.75, 6);
    expect(kline.takerBuyQuote).toBeCloseTo(71680.5, 6);
    expect(kline.openTime).toBe(1_700_000_000_000);
  });

  it('returns an empty estimate without candles', () => {
    const result = buildLiquidationLevels([], 100);
    expect(result.levels).toEqual([]);
    expect(result.buckets).toEqual([]);
  });

  it('derives bounded, labelled clusters from real traded volume', () => {
    const klines = makeKlines(168);
    const currentPrice = klines[klines.length - 1].close;
    const { levels, buckets } = buildLiquidationLevels(klines, currentPrice);

    expect(buckets.length).toBeGreaterThan(0);
    expect(levels.length).toBeGreaterThan(0);
    expect(levels.length).toBeLessThanOrEqual(30);

    for (const level of levels) {
      expect(level.intensity).toBeGreaterThan(0);
      expect(level.intensity).toBeLessThanOrEqual(100);
      expect(Math.abs(level.distancePercent)).toBeLessThanOrEqual(60);
      expect(['long', 'short']).toContain(level.side);
      expect([5, 10, 25, 50, 100]).toContain(level.leverage);
    }

    expect(levels.some((level) => level.side === 'long')).toBe(true);
    expect(levels.some((level) => level.side === 'short')).toBe(true);

    const intensities = levels.map((level) => level.intensity);
    expect([...intensities].sort((a, b) => b - a)).toEqual(intensities);
  });

  it('builds honest unavailable payloads instead of placeholder numbers', () => {
    const netFlow = unavailableNetFlow(null, null, '24h', 'No pair.');
    expect(netFlow.available).toBe(false);
    expect(netFlow.inflowUsd).toBe(0);
    expect(netFlow.netUsd).toBe(0);
    expect(netFlow.reason).toBe('No pair.');

    const whales = unavailableWhaleTrades(null, null, 'No pair.');
    expect(whales.available).toBe(false);
    expect(whales.trades).toEqual([]);
    expect(whales.reason).toBe('No pair.');
  });
});
