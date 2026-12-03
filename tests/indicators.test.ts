import { describe, expect, it } from 'vitest';
import {
  annualizedVolatility,
  atrPercentFromCloses,
  bollinger,
  computeIndicators,
  ema,
  logSlopePercentPerStep,
  macd,
  maxDrawdown,
  rsi,
  sma,
} from '@/lib/indicators';
import type { HistoryPoint } from '@/lib/types';

function dailySeries(points: number, start = 100, drift = 0.004): number[] {
  return Array.from({ length: points }, (_, index) =>
    start * Math.pow(1 + drift, index) * (1 + Math.sin(index / 5) * 0.02),
  );
}

function toHistory(values: number[]): HistoryPoint[] {
  const start = Date.UTC(2024, 0, 1);
  return values.map((price, index) => ({
    t: start + index * 86_400_000,
    price,
    marketCap: price * 1_000_000,
    volume: price * 10_000,
  }));
}

describe('indicators', () => {
  it('computes a simple moving average', () => {
    expect(sma([1, 2, 3, 4, 5], 5)).toBe(3);
    expect(sma([1, 2, 3, 4, 5], 2)).toBe(4.5);
    expect(sma([1, 2], 5)).toBeNull();
  });

  it('computes an exponential moving average', () => {
    const value = ema(dailySeries(60), 12);
    expect(value).not.toBeNull();
    expect(Number.isFinite(value as number)).toBe(true);
  });

  it('returns 100 for an unbroken uptrend and stays inside 0–100', () => {
    const rising = Array.from({ length: 40 }, (_, index) => 100 + index);
    expect(rsi(rising, 14)).toBe(100);

    const mixed = dailySeries(60);
    const value = rsi(mixed, 14);
    expect(value).not.toBeNull();
    expect(value as number).toBeGreaterThanOrEqual(0);
    expect(value as number).toBeLessThanOrEqual(100);
  });

  it('computes MACD components once there is enough history', () => {
    const result = macd(dailySeries(80));
    expect(result.macd).not.toBeNull();
    expect(result.signal).not.toBeNull();
    expect(result.histogram).not.toBeNull();
    expect(macd([1, 2, 3]).macd).toBeNull();
  });

  it('centres Bollinger bands on the 20-period mean', () => {
    const values = dailySeries(40);
    const bands = bollinger(values, 20, 2);
    expect(bands.middle).toBeCloseTo(sma(values, 20) as number, 6);
    expect(bands.upper as number).toBeGreaterThan(bands.middle as number);
    expect(bands.lower as number).toBeLessThan(bands.middle as number);
  });

  it('measures drawdown, volatility and slope', () => {
    expect(maxDrawdown([100, 50, 75])).toBeCloseTo(-50, 6);
    expect(maxDrawdown([100])).toBeNull();
    expect(annualizedVolatility(dailySeries(60))).toBeGreaterThan(0);
    expect(logSlopePercentPerStep(dailySeries(30, 100, 0.01))).toBeGreaterThan(0);
    expect(logSlopePercentPerStep([1, 1])).toBeNull();
  });

  it('derives ATR from close-to-close ranges', () => {
    const value = atrPercentFromCloses(dailySeries(40));
    expect(value).not.toBeNull();
    expect(value as number).toBeGreaterThan(0);
  });

  it('aggregates indicators from a price history', () => {
    const indicators = computeIndicators(toHistory(dailySeries(120)));

    expect(indicators.sma20).not.toBeNull();
    expect(indicators.sma50).not.toBeNull();
    expect(indicators.rsi14).not.toBeNull();
    expect(indicators.bollingerMiddle).not.toBeNull();
    expect(indicators.annualizedVolatility).not.toBeNull();
    expect(['bullish', 'neutral', 'bearish', 'unknown']).toContain(indicators.trendLabel);
    expect(indicators.priceVsSma50).not.toBeNull();
  });

  it('degrades to nulls with an empty history', () => {
    const indicators = computeIndicators([]);
    expect(indicators.sma20).toBeNull();
    expect(indicators.rsi14).toBeNull();
    expect(indicators.trendLabel).toBe('unknown');
    expect(indicators.maxDrawdown).toBeNull();
  });
});
