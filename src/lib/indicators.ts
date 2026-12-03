import type { HistoryPoint, Indicators, TrendLabel } from '@/lib/types';
import { round, standardDeviation } from '@/lib/utils';

/** Simple moving average of the last `period` values. */
export function sma(values: number[], period: number): number | null {
  if (values.length < period || period <= 0) return null;
  const slice = values.slice(-period);
  return slice.reduce((sum, value) => sum + value, 0) / period;
}

/** Exponential moving average series. */
export function emaSeries(values: number[], period: number): number[] {
  if (values.length === 0 || period <= 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [values[0]];
  for (let i = 1; i < values.length; i += 1) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

export function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const series = emaSeries(values, period);
  return series[series.length - 1] ?? null;
}

/** Wilder-style RSI computed from the requested number of raw changes. */
export function rsi(values: number[], period = 14): number | null {
  if (values.length < period + 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = values.length - period; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gain += diff;
    else loss -= diff;
  }
  const avgGain = gain / period;
  const avgLoss = loss / period;
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export interface MacdResult {
  macd: number | null;
  signal: number | null;
  histogram: number | null;
}

export function macd(values: number[], fast = 12, slow = 26, signalPeriod = 9): MacdResult {
  if (values.length < slow + signalPeriod) return { macd: null, signal: null, histogram: null };
  const fastSeries = emaSeries(values, fast);
  const slowSeries = emaSeries(values, slow);
  const macdLine: number[] = [];
  for (let i = 0; i < values.length; i += 1) {
    macdLine.push(fastSeries[i] - slowSeries[i]);
  }
  const signalSeries = emaSeries(macdLine, signalPeriod);
  const macdValue = macdLine[macdLine.length - 1] ?? null;
  const signalValue = signalSeries[signalSeries.length - 1] ?? null;
  return {
    macd: macdValue,
    signal: signalValue,
    histogram: macdValue !== null && signalValue !== null ? macdValue - signalValue : null,
  };
}

export interface BollingerResult {
  upper: number | null;
  middle: number | null;
  lower: number | null;
}

export function bollinger(values: number[], period = 20, multiplier = 2): BollingerResult {
  if (values.length < period) return { upper: null, middle: null, lower: null };
  const slice = values.slice(-period);
  const middle = slice.reduce((sum, value) => sum + value, 0) / period;
  const deviation = standardDeviation(slice);
  if (deviation === null) return { upper: null, middle, lower: null };
  return {
    upper: middle + multiplier * deviation,
    middle,
    lower: middle - multiplier * deviation,
  };
}

/** Annualised volatility (%) from daily closes. */
export function annualizedVolatility(values: number[]): number | null {
  if (values.length < 10) return null;
  const returns: number[] = [];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i - 1] > 0 && values[i] > 0) returns.push(Math.log(values[i] / values[i - 1]));
  }
  const deviation = standardDeviation(returns);
  if (deviation === null) return null;
  return deviation * Math.sqrt(365) * 100;
}

/** Maximum peak-to-trough drawdown over the series (%, negative). */
export function maxDrawdown(values: number[]): number | null {
  if (values.length < 2) return null;
  let peak = values[0];
  let worst = 0;
  for (const value of values) {
    if (value > peak) peak = value;
    const drawdown = ((value - peak) / peak) * 100;
    if (drawdown < worst) worst = drawdown;
  }
  return worst;
}

/**
 * Least-squares slope of ln(price), expressed as % change per step of the series
 * (per day for a daily series, per hour for an hourly series).
 */
export function logSlopePercentPerStep(values: number[]): number | null {
  const usable = values.filter((value) => value > 0);
  if (usable.length < 3) return null;
  const n = usable.length;
  const ys = usable.map((value) => Math.log(value));
  const meanX = (n - 1) / 2;
  const meanY = ys.reduce((sum, value) => sum + value, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i += 1) {
    numerator += (i - meanX) * (ys[i] - meanY);
    denominator += (i - meanX) ** 2;
  }
  if (denominator === 0) return null;
  return (Math.exp(numerator / denominator) - 1) * 100;
}

/**
 * ATR(14) as a percentage of the last close. CoinGecko's free price history has
 * no OHLC, so this uses close-to-close true-range proxies; the UI labels it as
 * such.
 */
export function atrPercentFromCloses(values: number[], period = 14): number | null {
  if (values.length < period + 1) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i += 1) {
    sum += Math.abs(values[i] - values[i - 1]);
  }
  const last = values[values.length - 1];
  if (!last) return null;
  return ((sum / period) / last) * 100;
}

function trendFromPrices(values: number[]): TrendLabel {
  if (values.length < 50) return 'unknown';
  const sma20Value = sma(values, 20);
  const sma50Value = sma(values, 50);
  const last = values[values.length - 1];
  if (sma20Value === null || sma50Value === null) return 'unknown';
  if (last > sma20Value && sma20Value > sma50Value) return 'bullish';
  if (last < sma20Value && sma20Value < sma50Value) return 'bearish';
  return 'neutral';
}

function nullable(value: number | null, decimals = 6): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return round(value, decimals);
}

/** Full technical indicator set for the coin detail page. */
export function computeIndicators(history: HistoryPoint[]): Indicators {
  const closes = history.map((point) => point.price).filter((price) => price > 0);
  const last = closes.length > 0 ? closes[closes.length - 1] : null;
  const sma20Value = sma(closes, 20);
  const sma50Value = sma(closes, 50);
  const macdResult = macd(closes);
  const bollingerResult = bollinger(closes, 20, 2);

  return {
    sma20: nullable(sma20Value),
    sma50: nullable(sma50Value),
    ema12: nullable(ema(closes, 12)),
    ema26: nullable(ema(closes, 26)),
    rsi14: nullable(rsi(closes, 14), 2),
    macd: nullable(macdResult.macd),
    macdSignal: nullable(macdResult.signal),
    macdHistogram: nullable(macdResult.histogram),
    bollingerUpper: nullable(bollingerResult.upper),
    bollingerMiddle: nullable(bollingerResult.middle),
    bollingerLower: nullable(bollingerResult.lower),
    atr14Percent: nullable(atrPercentFromCloses(closes, 14), 2),
    annualizedVolatility: nullable(annualizedVolatility(closes), 2),
    maxDrawdown: nullable(maxDrawdown(closes), 2),
    priceVsSma50:
      last !== null && sma50Value !== null && sma50Value !== 0
        ? round(((last - sma50Value) / sma50Value) * 100, 2)
        : null,
    trendLabel: trendFromPrices(closes),
  };
}
