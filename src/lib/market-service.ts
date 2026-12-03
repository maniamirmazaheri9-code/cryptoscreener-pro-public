import { withCache } from '@/lib/cache';
import { env } from '@/lib/env';
import { computeIndicators } from '@/lib/indicators';
import {
  fetchCoinHistory,
  fetchGlobalMarket,
  fetchTopCoins,
  type GlobalMarketData,
} from '@/lib/providers/coingecko';
import { fetchTopCoinsFromCoincap } from '@/lib/providers/coincap';
import { findBenchmark, scoreUniverse } from '@/lib/scoring';
import type { CacheMeta, Coin, GlobalResponse, HistoryPoint, ScoredCoin } from '@/lib/types';
import { median } from '@/lib/utils';

export interface MarketSnapshot {
  coins: Coin[];
  scored: ScoredCoin[];
  provider: string;
  cache: CacheMeta;
  generatedAt: string;
  warnings: string[];
}

type MarketPayload = { coins: Coin[]; source: string };

async function loadMarket(): Promise<{ value: MarketPayload; source: string }> {
  try {
    const result = await fetchTopCoins();
    const value = { coins: result.value, source: result.source };
    return { value, source: result.source };
  } catch (primaryError) {
    if (!env.fallback.enabled) throw primaryError;
    try {
      const fallback = await fetchTopCoinsFromCoincap();
      const value = { coins: fallback.value, source: fallback.source };
      return { value, source: fallback.source };
    } catch {
      throw primaryError;
    }
  }
}

function buildWarnings(payload: MarketPayload, cache: CacheMeta): string[] {
  const warnings: string[] = [];

  if (cache.stale) {
    warnings.push(
      `Market data is stale: the last successful refresh was ${Math.round(cache.ageSeconds)}s ago ` +
        `and the upstream provider is currently failing. Data older than ${env.cache.maxStaleSeconds}s is never served.`,
    );
  }

  if (payload.source.startsWith('coincap')) {
    warnings.push(
      'CoinGecko is unreachable, so the degraded CoinCap feed is in use: 1h/7d/30d changes, all-time highs and 7-day price history are unavailable and the affected factors are excluded rather than guessed.',
    );
  }

  if (payload.coins.length < 250) {
    warnings.push(
      `The provider returned ${payload.coins.length} coins instead of the requested 250; rankings and cross-sectional percentiles cover that smaller universe.`,
    );
  }

  return warnings;
}

function buildSnapshot(outcome: {
  value: MarketPayload;
  source: string;
  meta: CacheMeta;
}): MarketSnapshot {
  const scored = scoreUniverse(outcome.value.coins);
  return {
    coins: outcome.value.coins,
    scored,
    provider: outcome.value.source,
    cache: outcome.meta,
    generatedAt: new Date().toISOString(),
    warnings: buildWarnings(outcome.value, outcome.meta),
  };
}

/** Cached top-250 snapshot (60s TTL, 900s stale ceiling) plus scored universe. */
export async function getMarketSnapshot(): Promise<MarketSnapshot> {
  const outcome = await withCache<MarketPayload>({
    key: 'market:top250:usd',
    ttlSeconds: env.cache.marketTtlSeconds,
    maxStaleSeconds: env.cache.maxStaleSeconds,
    loader: loadMarket,
  });
  return buildSnapshot(outcome);
}

export async function findScoredCoin(
  identifier: string,
): Promise<{ snapshot: MarketSnapshot; scored: ScoredCoin } | null> {
  const snapshot = await getMarketSnapshot();
  const needle = identifier.toLowerCase();
  const byId = snapshot.scored.find((entry) => entry.coin.id.toLowerCase() === needle);
  if (byId) return { snapshot, scored: byId };
  const bySymbol = snapshot.scored.find((entry) => entry.coin.symbol.toLowerCase() === needle);
  if (bySymbol) return { snapshot, scored: bySymbol };
  return null;
}

export interface HistoryBundle {
  history: HistoryPoint[];
  indicators: ReturnType<typeof computeIndicators>;
  cache: CacheMeta;
  source: string;
}

/** Real historical prices / market caps / volumes for one coin. */
export async function getCoinHistory(
  coinId: string,
  days = 90,
): Promise<HistoryBundle> {
  const outcome = await withCache<HistoryPoint[]>({
    key: `history:${coinId}:${days}`,
    ttlSeconds: env.cache.coinDetailTtlSeconds,
    maxStaleSeconds: env.cache.maxStaleSeconds,
    loader: () => fetchCoinHistory(coinId, days),
  });

  return {
    history: outcome.value,
    indicators: computeIndicators(outcome.value),
    cache: outcome.meta,
    source: outcome.source,
  };
}

export interface GlobalOverview extends GlobalResponse {
  cacheMeta: CacheMeta;
  warnings: string[];
}

function deriveGlobal(coins: Coin[]): GlobalMarketData {
  let totalMarketCap = 0;
  let totalVolume = 0;
  let hasMarketCap = false;
  let hasVolume = false;

  for (const coin of coins) {
    if (coin.marketCap !== null) {
      totalMarketCap += coin.marketCap;
      hasMarketCap = true;
    }
    if (coin.volume24h !== null) {
      totalVolume += coin.volume24h;
      hasVolume = true;
    }
  }

  const btc = findBenchmark(coins);
  const btcMarketCap = btc?.marketCap ?? null;
  return {
    totalMarketCapUsd: hasMarketCap ? totalMarketCap : null,
    totalVolumeUsd: hasVolume ? totalVolume : null,
    marketCapChange24h: null,
    btcDominance:
      btcMarketCap !== null && totalMarketCap > 0 ? (btcMarketCap / totalMarketCap) * 100 : null,
    ethDominance: null,
    activeCryptocurrencies: null,
  };
}

/** Market-wide overview: global aggregate (cached 5 min) + snapshot statistics. */
export async function getGlobalOverview(snapshot: MarketSnapshot): Promise<GlobalOverview> {
  let global: GlobalMarketData;
  let cacheMeta: CacheMeta;
  const warnings: string[] = [];

  try {
    const outcome = await withCache<GlobalMarketData>({
      key: 'global:usd',
      ttlSeconds: 300,
      maxStaleSeconds: env.cache.maxStaleSeconds,
      loader: fetchGlobalMarket,
    });
    global = outcome.value;
    cacheMeta = outcome.meta;
  } catch {
    global = deriveGlobal(snapshot.coins);
    cacheMeta = {
      hit: false,
      stale: false,
      ageSeconds: 0,
      ttlSeconds: 300,
      fetchedAt: new Date().toISOString(),
      source: 'derived:top250',
    };
    warnings.push(
      'Global aggregate endpoint is unavailable; totals, dominance and the 24h change are derived from the top-250 snapshot where possible.',
    );
  }

  const scoredValues = snapshot.scored
    .map((entry) => entry.score)
    .filter((value): value is number => value !== null);

  let topGainer: GlobalResponse['data']['topGainer'] = null;
  let topLoser: GlobalResponse['data']['topLoser'] = null;
  let bullishCount = 0;
  let bearishCount = 0;

  for (const coin of snapshot.coins) {
    const change = coin.change24h;
    if (change === null) continue;
    if (change > 0) bullishCount += 1;
    else if (change < 0) bearishCount += 1;

    if (coin.marketCap === null || coin.marketCap < 50_000_000) continue;

    const candidate = {
      id: coin.id,
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      change24h: change,
    };
    if (topGainer === null || change > topGainer.change24h) topGainer = candidate;
    if (topLoser === null || change < topLoser.change24h) topLoser = candidate;
  }

  return {
    data: {
      totalMarketCapUsd: global.totalMarketCapUsd,
      totalVolumeUsd: global.totalVolumeUsd,
      marketCapChange24h: global.marketCapChange24h,
      btcDominance: global.btcDominance,
      ethDominance: global.ethDominance,
      activeCryptocurrencies: global.activeCryptocurrencies,
      topGainer,
      topLoser,
      coinsTracked: snapshot.coins.length,
      bullishCount,
      bearishCount,
      medianScore: median(scoredValues),
    },
    meta: {
      cache: cacheMeta,
      generatedAt: new Date().toISOString(),
      provider: snapshot.provider,
      warnings: [...snapshot.warnings, ...warnings],
    },
    cacheMeta,
    warnings,
  };
}
