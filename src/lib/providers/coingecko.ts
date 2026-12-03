import { z } from 'zod';
import { env } from '@/lib/env';
import { fetchJson } from '@/lib/http';
import type { Coin, HistoryPoint, MarketValueState } from '@/lib/types';
import { toNumberOrNull, toPositiveNumberOrNull } from '@/lib/utils';

const numeric = z.unknown().optional();

const marketRowSchema = z
  .object({
    id: z.string().min(1),
    symbol: z.string().min(1),
    name: z.string().min(1),
    image: z.string().nullish(),
    current_price: numeric,
    market_cap: numeric,
    market_cap_rank: numeric,
    fully_diluted_valuation: numeric,
    total_volume: numeric,
    high_24h: numeric,
    low_24h: numeric,
    price_change_24h: numeric,
    price_change_percentage_24h: numeric,
    price_change_percentage_1h_in_currency: numeric,
    price_change_percentage_24h_in_currency: numeric,
    price_change_percentage_7d_in_currency: numeric,
    price_change_percentage_30d_in_currency: numeric,
    circulating_supply: numeric,
    total_supply: numeric,
    max_supply: numeric,
    ath: numeric,
    ath_change_percentage: numeric,
    atl: numeric,
    atl_change_percentage: numeric,
    last_updated: z.string().nullish(),
    sparkline_in_7d: z.object({ price: z.array(z.number()) }).nullish(),
  })
  .passthrough();

const marketsSchema = z.array(marketRowSchema);

const historySchema = z.object({
  prices: z.array(z.tuple([z.number(), z.number()])).default([]),
  market_caps: z.array(z.tuple([z.number(), z.number()])).default([]),
  total_volumes: z.array(z.tuple([z.number(), z.number()])).default([]),
});

const globalSchema = z.object({
  data: z.object({
    total_market_cap: z.record(z.string(), z.number()).nullish(),
    total_volume: z.record(z.string(), z.number()).nullish(),
    market_cap_change_percentage_24h_usd: numeric,
    market_cap_percentage: z.record(z.string(), z.number()).nullish(),
    active_cryptocurrencies: numeric,
  }),
});

function apiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!env.coingecko.apiKey) return headers;
  if (env.coingecko.plan === 'pro') headers['x-cg-pro-api-key'] = env.coingecko.apiKey;
  else if (env.coingecko.plan === 'demo') headers['x-cg-demo-api-key'] = env.coingecko.apiKey;
  return headers;
}

export function coingeckoSource(): string {
  return env.coingecko.apiKey ? `coingecko:${env.coingecko.plan}` : 'coingecko:public';
}

function buildUrl(path: string, params: Record<string, string>): string {
  const search = new URLSearchParams(params).toString();
  return `${env.coingecko.baseUrl.replace(/\/$/, '')}${path}${search ? `?${search}` : ''}`;
}

export function marketValueState(row: z.infer<typeof marketRowSchema>, key: string): MarketValueState {
  if (!Object.prototype.hasOwnProperty.call(row, key)) return 'missing';
  const value = (row as Record<string, unknown>)[key];
  if (value === null) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || (NON_NEGATIVE_FIELDS.has(key) && value < 0)) return 'invalid';
    return value === 0 ? 'zero' : 'available';
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || (NON_NEGATIVE_FIELDS.has(key) && parsed < 0)) return 'invalid';
    return parsed === 0 ? 'zero' : 'available';
  }
  return 'invalid';
}

const NON_NEGATIVE_FIELDS = new Set([
  'current_price',
  'market_cap',
  'market_cap_rank',
  'fully_diluted_valuation',
  'total_volume',
  'high_24h',
  'low_24h',
  'circulating_supply',
  'total_supply',
  'max_supply',
  'ath',
  'atl',
]);

const MARKET_VALUE_FIELDS = [
  'current_price',
  'market_cap',
  'market_cap_rank',
  'fully_diluted_valuation',
  'total_volume',
  'high_24h',
  'low_24h',
  'price_change_24h',
  'price_change_percentage_24h',
  'price_change_percentage_1h_in_currency',
  'price_change_percentage_24h_in_currency',
  'price_change_percentage_7d_in_currency',
  'price_change_percentage_30d_in_currency',
  'circulating_supply',
  'total_supply',
  'max_supply',
  'ath',
  'ath_change_percentage',
  'atl',
  'atl_change_percentage',
] as const;

export function mapMarketRow(row: z.infer<typeof marketRowSchema>): Coin {
  const dataStates = Object.fromEntries(
    MARKET_VALUE_FIELDS.map((key) => [key, marketValueState(row, key)]),
  );
  const rawSparkline = row.sparkline_in_7d?.price ?? null;
  const sparkline7d =
    rawSparkline && rawSparkline.length > 0
      ? rawSparkline.filter((price) => Number.isFinite(price) && price > 0)
      : null;

  return {
    id: row.id,
    symbol: row.symbol,
    name: row.name,
    image: row.image ?? null,
    price: toPositiveNumberOrNull(row.current_price),
    marketCap: toPositiveNumberOrNull(row.market_cap),
    marketCapRank:
      marketValueState(row, 'market_cap_rank') === 'available'
        ? toNumberOrNull(row.market_cap_rank)
        : null,
    fullyDilutedValuation: toPositiveNumberOrNull(row.fully_diluted_valuation),
    volume24h: toPositiveNumberOrNull(row.total_volume),
    high24h: toPositiveNumberOrNull(row.high_24h),
    low24h: toPositiveNumberOrNull(row.low_24h),
    priceChange24h: toNumberOrNull(row.price_change_24h),
    change1h: toNumberOrNull(row.price_change_percentage_1h_in_currency),
    change24h:
      toNumberOrNull(row.price_change_percentage_24h_in_currency) ??
      toNumberOrNull(row.price_change_percentage_24h),
    change7d: toNumberOrNull(row.price_change_percentage_7d_in_currency),
    change30d: toNumberOrNull(row.price_change_percentage_30d_in_currency),
    circulatingSupply: toPositiveNumberOrNull(row.circulating_supply),
    totalSupply: toPositiveNumberOrNull(row.total_supply),
    maxSupply: toPositiveNumberOrNull(row.max_supply),
    ath: toPositiveNumberOrNull(row.ath),
    athChangePercentage: toNumberOrNull(row.ath_change_percentage),
    atl: toPositiveNumberOrNull(row.atl),
    atlChangePercentage: toNumberOrNull(row.atl_change_percentage),
    lastUpdated: row.last_updated ?? null,
    sparkline7d: sparkline7d && sparkline7d.length >= 2 ? sparkline7d : null,
    dataStates,
    provider: 'coingecko',
  };
}

/** Top 250 coins by market capitalisation, quoted in USD. */
export async function fetchTopCoins(): Promise<{ value: Coin[]; source: string }> {
  const url = buildUrl('/coins/markets', {
    vs_currency: 'usd',
    order: 'market_cap_desc',
    per_page: '250',
    page: '1',
    sparkline: 'true',
    price_change_percentage: '1h,24h,7d,30d',
    locale: 'en',
  });

  const payload = await fetchJson<unknown>({
    url,
    label: 'CoinGecko /coins/markets',
    headers: apiHeaders(),
    timeoutMs: env.coingecko.timeoutMs,
    maxRetries: env.coingecko.maxRetries,
    validate: (data) => {
      marketsSchema.parse(data);
    },
  });

  const rows = marketsSchema.parse(payload);
  const coins = rows.map(mapMarketRow);

  return { value: coins, source: coingeckoSource() };
}

/** Real daily history (price, market cap, volume). Never synthetic. */
export async function fetchCoinHistory(
  id: string,
  days = 90,
): Promise<{ value: HistoryPoint[]; source: string }> {
  const url = buildUrl(`/coins/${encodeURIComponent(id)}/market_chart`, {
    vs_currency: 'usd',
    days: String(days),
    interval: days > 30 ? 'daily' : 'hourly',
  });

  const payload = await fetchJson<unknown>({
    url,
    label: `CoinGecko /coins/${id}/market_chart`,
    headers: apiHeaders(),
    timeoutMs: env.coingecko.timeoutMs,
    maxRetries: env.coingecko.maxRetries,
  });

  const parsed = historySchema.parse(payload);
  const points: HistoryPoint[] = [];

  for (let index = 0; index < parsed.prices.length; index += 1) {
    const [timestamp, price] = parsed.prices[index];
    if (!Number.isFinite(timestamp) || !Number.isFinite(price) || price <= 0) continue;
    points.push({
      t: timestamp,
      price,
      marketCap: parsed.market_caps[index]?.[1] ?? null,
      volume: parsed.total_volumes[index]?.[1] ?? null,
    });
  }

  return { value: points, source: `${coingeckoSource()}:history:${days}d` };
}

export interface GlobalMarketData {
  totalMarketCapUsd: number | null;
  totalVolumeUsd: number | null;
  marketCapChange24h: number | null;
  btcDominance: number | null;
  ethDominance: number | null;
  activeCryptocurrencies: number | null;
}

export async function fetchGlobalMarket(): Promise<{ value: GlobalMarketData; source: string }> {
  const payload = await fetchJson<unknown>({
    url: buildUrl('/global', {}),
    label: 'CoinGecko /global',
    headers: apiHeaders(),
    timeoutMs: env.coingecko.timeoutMs,
    maxRetries: 1,
  });

  const parsed = globalSchema.parse(payload);
  const data = parsed.data;

  return {
    value: {
      totalMarketCapUsd: toPositiveNumberOrNull(data.total_market_cap?.usd),
      totalVolumeUsd: toPositiveNumberOrNull(data.total_volume?.usd),
      marketCapChange24h: toNumberOrNull(data.market_cap_change_percentage_24h_usd),
      btcDominance: toNumberOrNull(data.market_cap_percentage?.btc),
      ethDominance: toNumberOrNull(data.market_cap_percentage?.eth),
      activeCryptocurrencies: toNumberOrNull(data.active_cryptocurrencies),
    },
    source: `${coingeckoSource()}:global`,
  };
}
