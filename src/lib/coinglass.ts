/**
 * CoinGlass API v4 adapter (optional).
 *
 * The app is fully usable without a CoinGlass key: whale trades and net flow
 * come from Binance public endpoints and the liquidation heatmap is a clearly
 * labelled estimate. Setting `COINGLASS_API_KEY` switches net flow and the
 * heatmap to CoinGlass provider data where the subscribed plan allows it
 * (net flow needs Startup, the heatmap needs Professional), and falls back to
 * the keyless readings where it does not.
 *
 * Every failure becomes an explicit `available: false` payload carrying the
 * reason — never zeroed, guessed or interpolated numbers.
 */

import { z } from 'zod';
import { withCache } from '@/lib/cache';
import { env } from '@/lib/env';
import { fetchJson, UpstreamError } from '@/lib/http';
import type {
  LiquidationHeatmap,
  LiquidationLevel,
  NetFlowResult,
  NetFlowTimeframe,
} from '@/lib/types';
import { clamp, round, toNumberOrNull } from '@/lib/utils';

const PROVIDER = 'CoinGlass';
const HEATMAP_MODEL = 'coinglass-model1' as const;

export const COINGLASS_HEATMAP_METHOD =
  'CoinGlass liquidation heatmap (Model 1): the model projects liquidation levels for several leverage tiers from market data and aggregates the intensity by price level.';

export const COINGLASS_HEATMAP_DISCLAIMER =
  'CoinGlass model output. The intensity is a model estimate at a time and price — not a liquidation amount, not USD, and not a confirmed order or open-interest reading.';

/** How long a rejected key/plan is remembered before the API is tried again. */
const BLOCK_MS = 10 * 60 * 1000;

/** How many recent heatmap columns are aggregated into current price levels. */
const HEATMAP_RECENT_COLUMNS = 12;

/** Maximum distance from the current price for a level to be listed. */
const HEATMAP_MAX_DISTANCE = 0.6;

let blockedUntil = 0;
let blockedReason: string | null = null;

export function isCoinglassConfigured(): boolean {
  return Boolean(env.coinglass.apiKey);
}

/** True while a rejected key or plan is being backed off. */
export function coinglassCooldown(): { active: boolean; reason: string | null } {
  if (blockedUntil > Date.now()) {
    return { active: true, reason: blockedReason };
  }
  return { active: false, reason: null };
}

/** Clears the back-off window (used by tests and by a key change). */
export function resetCoinglassCooldown(): void {
  blockedUntil = 0;
  blockedReason = null;
}

function block(reason: string): void {
  blockedUntil = Date.now() + BLOCK_MS;
  blockedReason = reason;
}

function gate(): string | null {
  const cooldown = coinglassCooldown();
  if (!cooldown.active) return null;
  return `${cooldown.reason ?? 'CoinGlass is temporarily skipped.'} Retrying in about ${Math.ceil(
    (blockedUntil - Date.now()) / 1000,
  )}s.`;
}

function reasonForError(error: unknown): string {
  if (error instanceof UpstreamError) {
    switch (error.status) {
      case 401: {
        const reason = 'CoinGlass rejected the API key (HTTP 401). Check COINGLASS_API_KEY.';
        block(reason);
        return reason;
      }
      case 403: {
        const reason =
          'This CoinGlass endpoint is not included in the subscribed API plan (HTTP 403). Net flow needs Startup; the liquidation heatmap needs Professional.';
        block(reason);
        return reason;
      }
      case 429:
        return 'CoinGlass rate limit reached; the next refresh will try again.';
      case 400:
        return 'CoinGlass rejected the request parameters (HTTP 400).';
      default:
        return `CoinGlass request failed (${error.code}).`;
    }
  }
  return 'CoinGlass could not be reached from this server.';
}

function headers(): Record<string, string> {
  return { 'CG-API-KEY': env.coinglass.apiKey ?? '' };
}

function url(path: string, params: Record<string, string>): string {
  const search = new URLSearchParams(params).toString();
  return `${env.coinglass.baseUrl.replace(/\/$/, '')}${path}${search ? `?${search}` : ''}`;
}

/* -------------------------------------------------------------------------- */
/* Net flow                                                                    */
/* -------------------------------------------------------------------------- */

const envelopeSchema = z.object({
  // CoinGlass answers `"code": "0"` on success; tolerate a numeric code too.
  code: z.union([z.string(), z.number()]),
  msg: z.string().nullish(),
  data: z.record(z.string(), z.unknown()).nullish(),
});

export function unavailableCoinglassNetFlow(
  symbol: string,
  coinId: string | null,
  timeframe: NetFlowTimeframe,
  reason: string,
): NetFlowResult {
  return {
    available: false,
    reason,
    coinId,
    baseSymbol: symbol.toUpperCase(),
    pair: `${symbol.toUpperCase()}USDT`,
    exchange: PROVIDER,
    timeframe,
    source: 'coinglass-futures',
    inflowUsd: 0,
    outflowUsd: 0,
    netUsd: 0,
    series: [],
    updatedAt: new Date().toISOString(),
    method:
      'CoinGlass futures net flow: taker buy volume minus taker sell volume across the configured exchanges, in USD.',
  };
}

/**
 * Maps a CoinGlass `/api/futures/coin/netflow` payload onto the app contract.
 * CoinGlass reports window totals, not a per-candle series, so `series` is
 * empty rather than an invented shape.
 */
export function mapCoinglassNetFlow(
  data: Record<string, unknown>,
  params: { symbol: string; coinId: string | null; timeframe: NetFlowTimeframe },
): NetFlowResult {
  const interval = params.timeframe;
  const buy = toNumberOrNull(data[`taker_buy_volume_usd_${interval}`]);
  const sell = toNumberOrNull(data[`taker_sell_volume_usd_${interval}`]);
  const net = toNumberOrNull(data[`net_flow_usd_${interval}`]);
  const base = unavailableCoinglassNetFlow(
    params.symbol,
    params.coinId,
    interval,
    `CoinGlass did not report the ${interval} taker buy/sell volumes for ${params.symbol.toUpperCase()}.`,
  );

  if (buy === null || sell === null) return base;

  const inflow = round(Math.max(0, buy), 2);
  const outflow = round(Math.max(0, sell), 2);

  return {
    ...base,
    available: true,
    reason: null,
    inflowUsd: inflow,
    outflowUsd: outflow,
    netUsd: round(net ?? inflow - outflow, 2),
  };
}

export async function fetchCoinglassNetFlow(query: {
  symbol: string;
  coinId: string | null;
  timeframe: NetFlowTimeframe;
}): Promise<NetFlowResult> {
  const symbol = query.symbol.toUpperCase();
  const gated = gate();
  if (gated) return unavailableCoinglassNetFlow(symbol, query.coinId, query.timeframe, gated);

  try {
    const payload = await fetchJson<unknown>({
      url: url('/api/futures/coin/netflow', {
        symbol,
        exchange_list: env.coinglass.exchanges,
      }),
      label: `CoinGlass netflow ${symbol}`,
      headers: headers(),
      timeoutMs: env.coinglass.timeoutMs,
      maxRetries: env.coinglass.maxRetries,
      validate: (data) => {
        envelopeSchema.parse(data);
      },
    });

    const parsed = envelopeSchema.parse(payload);
    if (String(parsed.code) !== '0' || !parsed.data) {
      return unavailableCoinglassNetFlow(
        symbol,
        query.coinId,
        query.timeframe,
        parsed.msg ? `CoinGlass answered: ${parsed.msg}` : 'CoinGlass returned no net flow data.',
      );
    }

    return mapCoinglassNetFlow(parsed.data, {
      symbol,
      coinId: query.coinId,
      timeframe: query.timeframe,
    });
  } catch (error) {
    return unavailableCoinglassNetFlow(
      symbol,
      query.coinId,
      query.timeframe,
      reasonForError(error),
    );
  }
}

export async function getCoinglassNetFlowCached(query: {
  symbol: string;
  coinId: string | null;
  timeframe: NetFlowTimeframe;
}): Promise<NetFlowResult> {
  const outcome = await withCache<NetFlowResult>({
    key: `cg:netflow:${query.symbol.toUpperCase()}:${query.timeframe}:${query.coinId ?? 'none'}`,
    ttlSeconds: env.cache.exchangeTtlSeconds,
    maxStaleSeconds: 300,
    loader: async () => {
      const value = await fetchCoinglassNetFlow(query);
      return { value, source: 'coinglass:futures-netflow' };
    },
  });
  return outcome.value;
}

/* -------------------------------------------------------------------------- */
/* Liquidation heatmap                                                         */
/* -------------------------------------------------------------------------- */

const heatmapEnvelopeSchema = z.object({
  code: z.union([z.string(), z.number()]),
  msg: z.string().nullish(),
  data: z
    .object({
      y_axis: z.array(z.unknown()).nullish(),
      liquidation_leverage_data: z.array(z.unknown()).nullish(),
      price_candlesticks: z.array(z.unknown()).nullish(),
      update_time: z.union([z.number(), z.string()]).nullish(),
    })
    .nullish(),
});

export function unavailableCoinglassHeatmap(
  pair: string,
  coinId: string | null,
  reason: string,
): LiquidationHeatmap {
  return {
    available: false,
    reason,
    coinId,
    baseSymbol: pair.replace(/USDT$/, ''),
    pair,
    exchange: 'Binance',
    provider: PROVIDER,
    model: HEATMAP_MODEL,
    providerNote: null,
    currentPrice: null,
    levels: [],
    priceBuckets: [],
    method: COINGLASS_HEATMAP_METHOD,
    disclaimer: COINGLASS_HEATMAP_DISCLAIMER,
    updatedAt: new Date().toISOString(),
  };
}

function toTimestamp(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const ms = numeric > 1e12 ? numeric : numeric * 1000;
  return new Date(ms).toISOString();
}

export interface CoinglassHeatmapPayload {
  y_axis?: unknown[] | null;
  liquidation_leverage_data?: unknown[] | null;
  price_candlesticks?: unknown[] | null;
  update_time?: number | string | null;
}

/**
 * Converts CoinGlass Model 1 heatmap data into price-level clusters.
 *
 * The heatmap point `[x, y, v]` means intensity `v` at candle `x` and price
 * `y_axis[y]`. Intensity is summed over the most recent columns, normalised to
 * 0–100 and paired with the side that would be liquidated at that price.
 */
export function mapCoinglassHeatmap(
  data: CoinglassHeatmapPayload,
  params: { pair: string; coinId: string | null; range: string },
): LiquidationHeatmap {
  const prices = (data.y_axis ?? [])
    .map((value) => toNumberOrNull(value))
    .filter((value): value is number => value !== null && value > 0);
  const candles = (data.price_candlesticks ?? []).filter(
    (row): row is unknown[] => Array.isArray(row),
  );
  const points = (data.liquidation_leverage_data ?? []).filter(
    (row): row is unknown[] => Array.isArray(row),
  );

  const unavailable = (reason: string): LiquidationHeatmap => {
    const base = unavailableCoinglassHeatmap(params.pair, params.coinId, reason);
    return { ...base, updatedAt: toTimestamp(data.update_time) ?? base.updatedAt };
  };

  if (prices.length === 0 || candles.length === 0) {
    return unavailable('CoinGlass returned no price axis or candles for this pair.');
  }

  const lastClose = toNumberOrNull(candles[candles.length - 1]?.[4]);
  if (lastClose === null || lastClose <= 0) {
    return unavailable('CoinGlass returned candles without a usable close price.');
  }

  const firstColumn = Math.max(0, candles.length - HEATMAP_RECENT_COLUMNS);
  const totals = new Map<number, number>();

  for (const point of points) {
    const x = toNumberOrNull(point[0]);
    const y = toNumberOrNull(point[1]);
    const intensity = toNumberOrNull(point[2]);
    if (x === null || y === null || intensity === null) continue;
    if (!Number.isInteger(x) || !Number.isInteger(y)) continue;
    if (intensity <= 0) continue;
    if (x < firstColumn || x >= candles.length) continue;
    if (y < 0 || y >= prices.length) continue;
    totals.set(y, (totals.get(y) ?? 0) + intensity);
  }

  const candidates = Array.from(totals.entries())
    .map(([index, intensity]) => ({ price: prices[index], intensity }))
    .filter(
      (entry) =>
        Number.isFinite(entry.price) &&
        entry.price > 0 &&
        Math.abs((entry.price - lastClose) / lastClose) <= HEATMAP_MAX_DISTANCE,
    );

  if (candidates.length === 0) {
    return {
      ...unavailable('CoinGlass returned no liquidation intensity near the current price.'),
      currentPrice: round(lastClose, 8),
    };
  }

  const maxIntensity = candidates.reduce((peak, entry) => Math.max(peak, entry.intensity), 0);
  const levels: LiquidationLevel[] = candidates
    .map((entry) => ({
      price: round(entry.price, 8),
      intensity: round(clamp((entry.intensity / maxIntensity) * 100, 0, 100), 2),
      // CoinGlass aggregates every leverage tier, so no single leverage applies.
      leverage: 0,
      side: entry.price < lastClose ? ('long' as const) : ('short' as const),
      distancePercent: round(((entry.price - lastClose) / lastClose) * 100, 2),
    }))
    .sort((a, b) => b.intensity - a.intensity)
    .slice(0, 30);

  return {
    available: true,
    reason: null,
    coinId: params.coinId,
    baseSymbol: params.pair.replace(/USDT$/, ''),
    pair: params.pair,
    exchange: 'Binance',
    provider: PROVIDER,
    model: HEATMAP_MODEL,
    providerNote: `Model 1 over a ${params.range} window, aggregated across the last ${Math.min(
      HEATMAP_RECENT_COLUMNS,
      candles.length,
    )} candles. Intensity is model-relative (0–100), not a dollar amount.`,
    currentPrice: round(lastClose, 8),
    levels,
    priceBuckets: [],
    method: COINGLASS_HEATMAP_METHOD,
    disclaimer: COINGLASS_HEATMAP_DISCLAIMER,
    updatedAt: toTimestamp(data.update_time) ?? new Date().toISOString(),
  };
}

export async function fetchCoinglassHeatmap(query: {
  pair: string;
  coinId: string | null;
  range?: string;
}): Promise<LiquidationHeatmap> {
  const pair = query.pair.toUpperCase();
  const range = query.range ?? env.coinglass.heatmapRange;
  const gated = gate();
  if (gated) return unavailableCoinglassHeatmap(pair, query.coinId, gated);

  try {
    const payload = await fetchJson<unknown>({
      url: url('/api/futures/liquidation/heatmap/model1', {
        exchange: 'Binance',
        symbol: pair,
        range,
      }),
      label: `CoinGlass heatmap ${pair}`,
      headers: headers(),
      timeoutMs: env.coinglass.timeoutMs,
      maxRetries: env.coinglass.maxRetries,
      validate: (data) => {
        heatmapEnvelopeSchema.parse(data);
      },
    });

    const parsed = heatmapEnvelopeSchema.parse(payload);
    if (String(parsed.code) !== '0' || !parsed.data) {
      return unavailableCoinglassHeatmap(
        pair,
        query.coinId,
        parsed.msg ? `CoinGlass answered: ${parsed.msg}` : 'CoinGlass returned no heatmap data.',
      );
    }

    return mapCoinglassHeatmap(parsed.data, { pair, coinId: query.coinId, range });
  } catch (error) {
    return unavailableCoinglassHeatmap(pair, query.coinId, reasonForError(error));
  }
}

export async function getCoinglassHeatmapCached(query: {
  pair: string;
  coinId: string | null;
  range?: string;
}): Promise<LiquidationHeatmap> {
  const outcome = await withCache<LiquidationHeatmap>({
    key: `cg:heatmap:${query.pair.toUpperCase()}:${query.range ?? env.coinglass.heatmapRange}:${
      query.coinId ?? 'none'
    }`,
    ttlSeconds: 300,
    maxStaleSeconds: 900,
    loader: async () => {
      const value = await fetchCoinglassHeatmap(query);
      return { value, source: 'coinglass:liquidation-heatmap' };
    },
  });
  return outcome.value;
}
