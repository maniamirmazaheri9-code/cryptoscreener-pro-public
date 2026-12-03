import { z } from 'zod';
import { env } from '@/lib/env';
import { fetchJson } from '@/lib/http';
import type { Coin } from '@/lib/types';
import { toNumberOrNull, toPositiveNumberOrNull } from '@/lib/utils';

/**
 * Degraded secondary provider.
 *
 * CoinCap is only used when CoinGecko is unreachable AND the cache has nothing
 * within the stale window. It returns a smaller field set (no sparkline, no 1h /
 * 7d / 30d changes, no ATH), so those fields become `null` and the scoring
 * engine reports the affected factors as unavailable — they are never filled in
 * with invented numbers.
 */

const assetSchema = z
  .object({
    id: z.string().min(1),
    rank: z.union([z.string(), z.number()]).nullish(),
    symbol: z.string().min(1),
    name: z.string().min(1),
    supply: z.union([z.string(), z.number()]).nullish(),
    maxSupply: z.union([z.string(), z.number()]).nullish(),
    marketCapUsd: z.union([z.string(), z.number()]).nullish(),
    volumeUsd24Hr: z.union([z.string(), z.number()]).nullish(),
    priceUsd: z.union([z.string(), z.number()]).nullish(),
    changePercent24Hr: z.union([z.string(), z.number()]).nullish(),
    vwap24Hr: z.union([z.string(), z.number()]).nullish(),
  })
  .passthrough();

const assetsSchema = z.object({ data: z.array(assetSchema) });

function mapAsset(row: z.infer<typeof assetSchema>): Coin | null {
  const price = toPositiveNumberOrNull(row.priceUsd);
  if (price === null) return null;

  return {
    id: row.id,
    symbol: row.symbol,
    name: row.name,
    image: null,
    price,
    marketCap: toPositiveNumberOrNull(row.marketCapUsd),
    marketCapRank: toNumberOrNull(row.rank),
    fullyDilutedValuation: null,
    volume24h: toPositiveNumberOrNull(row.volumeUsd24Hr),
    high24h: null,
    low24h: null,
    priceChange24h: null,
    change1h: null,
    change24h: toNumberOrNull(row.changePercent24Hr),
    change7d: null,
    change30d: null,
    circulatingSupply: toPositiveNumberOrNull(row.supply),
    totalSupply: null,
    maxSupply: toPositiveNumberOrNull(row.maxSupply),
    ath: null,
    athChangePercentage: null,
    atl: null,
    atlChangePercentage: null,
    // CoinCap's asset endpoint does not expose a per-asset update timestamp.
    lastUpdated: null,
    sparkline7d: null,
    provider: 'coincap',
  };
}

export async function fetchTopCoinsFromCoincap(): Promise<{ value: Coin[]; source: string }> {
  const url = `${env.fallback.baseUrl.replace(/\/$/, '')}/assets?limit=250`;

  const payload = await fetchJson<unknown>({
    url,
    label: 'CoinCap /assets',
    timeoutMs: 8_000,
    maxRetries: 1,
    validate: (data) => {
      assetsSchema.parse(data);
    },
  });

  const parsed = assetsSchema.parse(payload);
  const coins = parsed.data
    .map(mapAsset)
    .filter((coin): coin is Coin => coin !== null)
    .slice(0, 250);

  if (coins.length === 0) {
    throw new Error('CoinCap returned no usable assets');
  }

  return { value: coins, source: 'coincap:fallback' };
}
