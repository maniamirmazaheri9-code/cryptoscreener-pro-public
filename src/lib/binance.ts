import { z } from 'zod';
import { withCache } from '@/lib/cache';
import { env } from '@/lib/env';
import { fetchJson, UpstreamError } from '@/lib/http';
import type {
  LiquidationHeatmap,
  LiquidationLevel,
  NetFlowResult,
  NetFlowTimeframe,
  WhaleTrade,
  WhaleTradesResult,
} from '@/lib/types';
import { clamp, round } from '@/lib/utils';

const EXCHANGE = 'Binance';

/** Symbols that are quote currencies / stablecoins and have no USDT spot pair. */
const NON_PAIR_BASES = new Set([
  'USDT',
  'USDC',
  'BUSD',
  'DAI',
  'TUSD',
  'FDUSD',
  'USDD',
  'PYUSD',
  'USDE',
  'UST',
  'USTC',
  'WBTC',
  'WETH',
  'STETH',
  'WSTETH',
]);

const aggTradeSchema = z
  .object({
    a: z.number(),
    p: z.string(),
    q: z.string(),
    T: z.number(),
    m: z.boolean(),
  })
  .passthrough();

const aggTradesSchema = z.array(aggTradeSchema);

const klineSchema = z.array(z.union([z.number(), z.string()]));
const klinesSchema = z.array(klineSchema);

/** Conservative, uppercased base symbol — or `null` when no USDT pair can exist. */
export function binancePairFor(symbol: string): string | null {
  const base = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (base.length === 0) return null;
  if (NON_PAIR_BASES.has(base)) return null;
  return `${base}USDT`;
}

function url(path: string, params: Record<string, string>): string {
  const search = new URLSearchParams(params).toString();
  return `${env.binance.baseUrl.replace(/\/$/, '')}${path}?${search}`;
}

function unavailableReason(pair: string, error: unknown): string {
  if (error instanceof UpstreamError) {
    if (error.status === 400 || error.status === 404) {
      return `Binance spot does not list ${pair}, so this feed is unavailable for the coin.`;
    }
    if (error.status === 451) {
      return 'Binance refuses requests from this server region (HTTP 451), so this feed is unavailable.';
    }
    if (error.status === 429) {
      return 'Binance rate limit reached. The feed will recover on the next refresh.';
    }
    return `Binance request failed (${error.code}). The feed is unavailable right now.`;
  }
  return 'Exchange data could not be retrieved. The feed is unavailable right now.';
}

/* -------------------------------------------------------------------------- */
/* Whale trades                                                               */
/* -------------------------------------------------------------------------- */

const WHALE_LIMIT = 20;

export interface WhaleTradesQuery {
  pair: string;
  coinId: string | null;
  minUsd?: number;
}

export async function getWhaleTrades(query: WhaleTradesQuery): Promise<{
  value: WhaleTradesResult;
  source: string;
}> {
  const minUsd = query.minUsd ?? env.binance.whaleTradeMinUsd;

  try {
    const payload = await fetchJson<unknown>({
      url: url('/api/v3/aggTrades', { symbol: query.pair, limit: '1000' }),
      label: `Binance aggTrades ${query.pair}`,
      timeoutMs: env.binance.timeoutMs,
      maxRetries: 1,
      validate: (data) => {
        aggTradesSchema.parse(data);
      },
    });

    const rows = aggTradesSchema.parse(payload);
    const trades: WhaleTrade[] = [];

    for (const row of rows) {
      const price = Number(row.p);
      const quantity = Number(row.q);
      if (!Number.isFinite(price) || !Number.isFinite(quantity)) continue;
      if (price <= 0 || quantity <= 0) continue;
      trades.push({
        id: `${query.pair}-${row.a}`,
        coinId: query.coinId,
        baseSymbol: query.pair.replace(/USDT$/, ''),
        pair: query.pair,
        exchange: EXCHANGE,
        // `m` = the buyer was the maker, so the aggressor was the seller.
        side: row.m ? 'sell' : 'buy',
        price,
        quantity,
        notional: price * quantity,
        timestamp: new Date(row.T).toISOString(),
      });
    }

    if (trades.length === 0) {
      return {
        value: {
          available: false,
          reason: 'Binance returned no recent aggregated trades for this pair.',
          coinId: query.coinId,
          baseSymbol: query.pair.replace(/USDT$/, ''),
          pair: query.pair,
          exchange: EXCHANGE,
          thresholdUsd: minUsd,
          thresholdAdjusted: false,
          windowSeconds: 0,
          updatedAt: new Date().toISOString(),
          trades: [],
        },
        source: 'binance:aggTrades',
      };
    }

    const aboveThreshold = trades.filter((trade) => trade.notional >= minUsd);
    const adjusted = aboveThreshold.length < 5;
    const selected = (adjusted ? [...trades] : aboveThreshold)
      .sort((a, b) => b.notional - a.notional)
      .slice(0, WHALE_LIMIT);

    const timestamps = trades.map((trade) => new Date(trade.timestamp).getTime());
    const windowSeconds = Math.max(
      0,
      Math.round((Math.max(...timestamps) - Math.min(...timestamps)) / 1000),
    );
    const effectiveThreshold = adjusted
      ? round(selected[selected.length - 1]?.notional ?? 0, 2)
      : minUsd;

    return {
      value: {
        available: true,
        reason: adjusted
          ? `Fewer than 5 prints exceeded $${Math.round(minUsd).toLocaleString('en-US')} in the sampled window, so the ${selected.length} largest prints are shown instead.`
          : null,
        coinId: query.coinId,
        baseSymbol: query.pair.replace(/USDT$/, ''),
        pair: query.pair,
        exchange: EXCHANGE,
        thresholdUsd: effectiveThreshold,
        thresholdAdjusted: adjusted,
        windowSeconds,
        updatedAt: new Date().toISOString(),
        trades: selected,
      },
      source: 'binance:aggTrades',
    };
  } catch (error) {
    return {
      value: {
        available: false,
        reason: unavailableReason(query.pair, error),
        coinId: query.coinId,
        baseSymbol: query.pair.replace(/USDT$/, ''),
        pair: query.pair,
        exchange: EXCHANGE,
        thresholdUsd: minUsd,
        thresholdAdjusted: false,
        windowSeconds: 0,
        updatedAt: new Date().toISOString(),
        trades: [],
      },
      source: 'binance:aggTrades',
    };
  }
}

export async function getWhaleTradesCached(query: WhaleTradesQuery): Promise<WhaleTradesResult> {
  const minUsd = query.minUsd ?? env.binance.whaleTradeMinUsd;
  const outcome = await withCache<WhaleTradesResult>({
    key: `whales:${query.pair}:${query.coinId ?? 'none'}:${minUsd}`,
    ttlSeconds: env.cache.exchangeTtlSeconds,
    maxStaleSeconds: 300,
    loader: () => getWhaleTrades(query),
  });
  return outcome.value;
}

/* -------------------------------------------------------------------------- */
/* Net taker flow                                                             */
/* -------------------------------------------------------------------------- */

const TIMEFRAMES: Record<NetFlowTimeframe, { interval: string; limit: number }> = {
  '1h': { interval: '5m', limit: 12 },
  '4h': { interval: '15m', limit: 16 },
  '24h': { interval: '1h', limit: 24 },
  '7d': { interval: '4h', limit: 42 },
};

export interface Kline {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume: number;
  trades: number;
  takerBuyBase: number;
  takerBuyQuote: number;
}

export function parseKlines(payload: unknown): Kline[] {
  const rows = klinesSchema.parse(payload);
  const klines: Kline[] = [];

  for (const row of rows) {
    if (row.length < 11) continue;
    const openTime = Number(row[0]);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    const quoteVolume = Number(row[7]);
    const trades = Number(row[8]);
    const takerBuyBase = Number(row[9]);
    const takerBuyQuote = Number(row[10]);

    if (!Number.isFinite(openTime) || !Number.isFinite(close) || close <= 0) continue;
    klines.push({
      openTime,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) ? volume : 0,
      quoteVolume: Number.isFinite(quoteVolume) ? quoteVolume : 0,
      trades: Number.isFinite(trades) ? trades : 0,
      takerBuyBase: Number.isFinite(takerBuyBase) ? takerBuyBase : 0,
      takerBuyQuote: Number.isFinite(takerBuyQuote) ? takerBuyQuote : 0,
    });
  }

  return klines;
}

export async function fetchKlines(
  pair: string,
  interval: string,
  limit: number,
): Promise<Kline[]> {
  const payload = await fetchJson<unknown>({
    url: url('/api/v3/klines', { symbol: pair, interval, limit: String(limit) }),
    label: `Binance klines ${pair} ${interval}`,
    timeoutMs: env.binance.timeoutMs,
    maxRetries: 1,
  });
  return parseKlines(payload);
}

/**
 * Net taker flow from real Binance spot trades.
 *
 * Inflow  = USDT bought by taker buyers (aggressive buys).
 * Outflow = total quote volume − taker buy quote volume (aggressive sells).
 * Net     = inflow − outflow.
 */
export async function getNetFlow(params: {
  pair: string;
  coinId: string | null;
  timeframe: NetFlowTimeframe;
}): Promise<{ value: NetFlowResult; source: string }> {
  const config = TIMEFRAMES[params.timeframe];

  try {
    const klines = await fetchKlines(params.pair, config.interval, config.limit);

    if (klines.length === 0) {
      return {
        value: {
          available: false,
          reason: 'Binance returned no candles for this pair.',
          coinId: params.coinId,
          baseSymbol: params.pair.replace(/USDT$/, ''),
          pair: params.pair,
          exchange: EXCHANGE,
          timeframe: params.timeframe,
          source: 'binance-spot',
          inflowUsd: 0,
          outflowUsd: 0,
          netUsd: 0,
          series: [],
          updatedAt: new Date().toISOString(),
          method: 'Net taker flow from Binance spot candles.',
        },
        source: 'binance:klines',
      };
    }

    let inflow = 0;
    let outflow = 0;
    const series: { t: number; net: number }[] = [];

    for (const kline of klines) {
      const buy = kline.takerBuyQuote;
      const sell = Math.max(0, kline.quoteVolume - kline.takerBuyQuote);
      inflow += buy;
      outflow += sell;
      series.push({
        t: kline.openTime,
        net: round(buy - sell, 2),
      });
    }

    return {
      value: {
        available: true,
        reason: null,
        coinId: params.coinId,
        baseSymbol: params.pair.replace(/USDT$/, ''),
        pair: params.pair,
        exchange: EXCHANGE,
        timeframe: params.timeframe,
        source: 'binance-spot',
        inflowUsd: round(inflow, 2),
        outflowUsd: round(outflow, 2),
        netUsd: round(inflow - outflow, 2),
        series,
        updatedAt: new Date().toISOString(),
        method:
          'Net taker flow derived from Binance spot candles: inflow is taker-buy quote volume, outflow is quote volume minus taker-buy volume.',
      },
      source: 'binance:klines',
    };
  } catch (error) {
    return {
      value: {
        available: false,
        reason: unavailableReason(params.pair, error),
        coinId: params.coinId,
        baseSymbol: params.pair.replace(/USDT$/, ''),
        pair: params.pair,
        exchange: EXCHANGE,
        timeframe: params.timeframe,
        source: 'binance-spot',
        inflowUsd: 0,
        outflowUsd: 0,
        netUsd: 0,
        series: [],
        updatedAt: new Date().toISOString(),
        method: 'Net taker flow from Binance spot candles.',
      },
      source: 'binance:klines',
    };
  }
}

export async function getNetFlowCached(params: {
  pair: string;
  coinId: string | null;
  timeframe: NetFlowTimeframe;
}): Promise<NetFlowResult> {
  const outcome = await withCache<NetFlowResult>({
    key: `netflow:${params.pair}:${params.timeframe}:${params.coinId ?? 'none'}`,
    ttlSeconds: env.cache.exchangeTtlSeconds,
    maxStaleSeconds: 300,
    loader: () => getNetFlow(params),
  });
  return outcome.value;
}

/* -------------------------------------------------------------------------- */
/* Liquidation heatmap (estimated from real traded volume)                    */
/* -------------------------------------------------------------------------- */

const LEVERAGES = [5, 10, 25, 50, 100];
const HEATMAP_DAYS = 7;

export const LIQUIDATION_METHOD =
  'Estimated: the last 7 days of 1-hour Binance candles are bucketed by traded price level, and each bucket is projected onto the 5x/10x/25x/50x/100x liquidation prices it would create if positions were opened at that level. Intensity is traded quote volume weighted by leverage.';

export const LIQUIDATION_DISCLAIMER =
  'Estimated only. Exchange liquidation engines, cross-margin offsets, open interest and actual position entry prices are not observable here, so no level shown is a confirmed order book fact.';

/** Provider metadata carried on every heatmap payload, whatever the source. */
export const LIQUIDATION_PROVIDER = 'Binance';
export const LIQUIDATION_MODEL = 'binance-volume-estimate' as const;

/** Builds estimated liquidation clusters from real OHLCV buckets. */
export function buildLiquidationLevels(
  klines: Kline[],
  currentPrice: number,
): { levels: LiquidationLevel[]; buckets: { price: number; volumeUsd: number }[] } {
  if (klines.length === 0 || currentPrice <= 0) return { levels: [], buckets: [] };

  // Bucket size: ~0.5% of the current price, normalised to a "nice" step.
  const rawStep = currentPrice * 0.005;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = Math.max(magnitude / 2, rawStep / 2);

  const bucketVolumes = new Map<number, number>();
  for (const kline of klines) {
    const typicalPrice = (kline.high + kline.low + kline.close) / 3;
    if (!Number.isFinite(typicalPrice) || typicalPrice <= 0) continue;
    const index = Math.round(typicalPrice / step);
    bucketVolumes.set(index, (bucketVolumes.get(index) ?? 0) + kline.quoteVolume);
  }

  const buckets = Array.from(bucketVolumes.entries())
    .map(([index, volumeUsd]) => ({ price: index * step, volumeUsd }))
    .sort((a, b) => a.price - b.price);

  const aggregated = new Map<string, LiquidationLevel>();

  for (const bucket of buckets) {
    if (bucket.volumeUsd <= 0) continue;
    for (const leverage of LEVERAGES) {
      const weight = leverage / 100;
      const intensity = bucket.volumeUsd * weight;

      const longPrice = bucket.price * (1 - 1 / leverage);
      const shortPrice = bucket.price * (1 + 1 / leverage);
      if (!Number.isFinite(longPrice) || !Number.isFinite(shortPrice)) continue;

      const longKey = `long:${leverage}:${longPrice.toFixed(8)}`;
      const shortKey = `short:${leverage}:${shortPrice.toFixed(8)}`;

      const existingLong = aggregated.get(longKey);
      if (existingLong) existingLong.intensity += intensity;
      else
        aggregated.set(longKey, {
          price: longPrice,
          intensity,
          leverage,
          side: 'long',
          distancePercent: 0,
        });

      const existingShort = aggregated.get(shortKey);
      if (existingShort) existingShort.intensity += intensity;
      else
        aggregated.set(shortKey, {
          price: shortPrice,
          intensity,
          leverage,
          side: 'short',
          distancePercent: 0,
        });
    }
  }

  const all = Array.from(aggregated.values()).filter((level) => {
    const distance = Math.abs((level.price - currentPrice) / currentPrice);
    return distance <= 0.6;
  });

  if (all.length === 0) return { levels: [], buckets };

  const maxIntensity = all.reduce((max, level) => Math.max(max, level.intensity), 0);

  const levels = all
    .map((level) => ({
      price: round(level.price, 8),
      intensity: round(clamp((level.intensity / maxIntensity) * 100, 0, 100), 2),
      leverage: level.leverage,
      side: level.side,
      distancePercent: round(((level.price - currentPrice) / currentPrice) * 100, 2),
    }))
    .sort((a, b) => b.intensity - a.intensity)
    .slice(0, 30);

  return { levels, buckets };
}

export async function getLiquidationHeatmap(params: {
  pair: string;
  coinId: string | null;
}): Promise<{ value: LiquidationHeatmap; source: string }> {
  const base = {
    coinId: params.coinId,
    baseSymbol: params.pair.replace(/USDT$/, ''),
    pair: params.pair,
    exchange: EXCHANGE,
    provider: LIQUIDATION_PROVIDER,
    model: LIQUIDATION_MODEL,
    providerNote: null as string | null,
    method: LIQUIDATION_METHOD,
    disclaimer: LIQUIDATION_DISCLAIMER,
    updatedAt: new Date().toISOString(),
  };

  try {
    const klines = await fetchKlines(params.pair, '1h', HEATMAP_DAYS * 24);
    if (klines.length === 0) {
      return {
        value: {
          available: false,
          reason: 'Binance returned no candles for this pair.',
          currentPrice: null,
          levels: [],
          priceBuckets: [],
          ...base,
        },
        source: 'binance:klines',
      };
    }

    const currentPrice = klines[klines.length - 1].close;
    const { levels, buckets } = buildLiquidationLevels(klines, currentPrice);

    return {
      value: {
        available: levels.length > 0,
        reason: levels.length > 0 ? null : 'Not enough usable candles to estimate clusters.',
        currentPrice: round(currentPrice, 8),
        levels,
        priceBuckets: buckets.map((bucket) => ({
          price: round(bucket.price, 8),
          volumeUsd: round(bucket.volumeUsd, 2),
        })),
        ...base,
      },
      source: 'binance:klines',
    };
  } catch (error) {
    return {
      value: {
        available: false,
        reason: unavailableReason(params.pair, error),
        currentPrice: null,
        levels: [],
        priceBuckets: [],
        ...base,
      },
      source: 'binance:klines',
    };
  }
}

export async function getLiquidationHeatmapCached(params: {
  pair: string;
  coinId: string | null;
}): Promise<LiquidationHeatmap> {
  const outcome = await withCache<LiquidationHeatmap>({
    key: `heatmap:${params.pair}:${params.coinId ?? 'none'}`,
    ttlSeconds: 300,
    maxStaleSeconds: 900,
    loader: () => getLiquidationHeatmap(params),
  });
  return outcome.value;
}

/** Coins the heatmap and flow panels are guaranteed to try first. */
export const MAJOR_SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX'];


/* -------------------------------------------------------------------------- */
/* Explicit "unavailable" builders                                            */
/* -------------------------------------------------------------------------- */

export function unavailableWhaleTrades(
  pair: string | null,
  coinId: string | null,
  reason: string,
): WhaleTradesResult {
  return {
    available: false,
    reason,
    coinId,
    baseSymbol: pair ? pair.replace(/USDT$/, '') : '',
    pair: pair ?? '',
    exchange: EXCHANGE,
    thresholdUsd: env.binance.whaleTradeMinUsd,
    thresholdAdjusted: false,
    windowSeconds: 0,
    updatedAt: new Date().toISOString(),
    trades: [],
  };
}

export function unavailableNetFlow(
  pair: string | null,
  coinId: string | null,
  timeframe: NetFlowTimeframe,
  reason: string,
): NetFlowResult {
  return {
    available: false,
    reason,
    coinId,
    baseSymbol: pair ? pair.replace(/USDT$/, '') : '',
    pair: pair ?? '',
    exchange: EXCHANGE,
    timeframe,
    source: 'binance-spot',
    inflowUsd: 0,
    outflowUsd: 0,
    netUsd: 0,
    series: [],
    updatedAt: new Date().toISOString(),
    method:
      'Net taker flow derived from Binance spot candles: inflow is taker-buy quote volume, outflow is quote volume minus taker-buy volume.',
  };
}

export function unavailableHeatmap(
  pair: string | null,
  coinId: string | null,
  reason: string,
): LiquidationHeatmap {
  return {
    available: false,
    reason,
    coinId,
    baseSymbol: pair ? pair.replace(/USDT$/, '') : '',
    pair: pair ?? '',
    exchange: EXCHANGE,
    provider: LIQUIDATION_PROVIDER,
    model: LIQUIDATION_MODEL,
    providerNote: null,
    currentPrice: null,
    levels: [],
    priceBuckets: [],
    method: LIQUIDATION_METHOD,
    disclaimer: LIQUIDATION_DISCLAIMER,
    updatedAt: new Date().toISOString(),
  };
}
