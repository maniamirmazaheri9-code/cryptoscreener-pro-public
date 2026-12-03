import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildApiMeta, errorResponse, jsonOk, NO_STORE_HEADERS } from '@/lib/api-helpers';
import { getMarketSnapshot } from '@/lib/market-service';
import { coinsDataSchema } from '@/lib/types';
import type { ChangeFilter, CoinsResponse, ScoredCoin } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SORT_KEYS = [
  'score',
  'rank',
  'price',
  'change1h',
  'change24h',
  'change7d',
  'change30d',
  'volume24h',
  'marketCap',
  'name',
  'symbol',
] as const;

const CHANGE_FILTERS = ['all', 'gainers', 'losers', 'up-7d', 'down-7d'] as const;

const querySchema = z.object({
  search: z.string().trim().max(80).optional().default(''),
  sort: z.enum(SORT_KEYS).optional().default('score'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  pageSize: z.coerce.number().int().min(5).max(250).optional().default(25),
  minScore: z.coerce.number().min(0).max(100).optional().default(0),
  minVolumeUsd: z.coerce.number().min(0).optional().default(0),
  change: z.enum(CHANGE_FILTERS).optional().default('all'),
  ids: z.string().max(4000).optional(),
});

type SortKey = (typeof SORT_KEYS)[number];

const ACCESSORS: Record<SortKey, (entry: ScoredCoin) => number | string | null> = {
  score: (entry) => entry.score,
  rank: (entry) => entry.coin.marketCapRank,
  price: (entry) => entry.coin.price,
  change1h: (entry) => entry.coin.change1h,
  change24h: (entry) => entry.coin.change24h,
  change7d: (entry) => entry.coin.change7d,
  change30d: (entry) => entry.coin.change30d,
  volume24h: (entry) => entry.coin.volume24h,
  marketCap: (entry) => entry.coin.marketCap,
  name: (entry) => entry.coin.name.toLowerCase(),
  symbol: (entry) => entry.coin.symbol.toLowerCase(),
};

function compareEntries(
  a: ScoredCoin,
  b: ScoredCoin,
  key: SortKey,
  order: 'asc' | 'desc',
): number {
  const valueA = ACCESSORS[key](a);
  const valueB = ACCESSORS[key](b);

  // Missing values always sort last, in both directions.
  if (valueA === null && valueB === null) return a.coin.id.localeCompare(b.coin.id);
  if (valueA === null) return 1;
  if (valueB === null) return -1;

  let result: number;
  if (typeof valueA === 'string' || typeof valueB === 'string') {
    result = String(valueA).localeCompare(String(valueB));
  } else {
    result = valueA - valueB;
  }
  if (result === 0) return a.coin.id.localeCompare(b.coin.id);
  return order === 'asc' ? result : -result;
}

function matchesChangeFilter(entry: ScoredCoin, filter: ChangeFilter): boolean {
  const change24h = entry.coin.change24h;
  const change7d = entry.coin.change7d;
  switch (filter) {
    case 'gainers':
      return change24h !== null && change24h > 0;
    case 'losers':
      return change24h !== null && change24h < 0;
    case 'up-7d':
      return change7d !== null && change7d > 0;
    case 'down-7d':
      return change7d !== null && change7d < 0;
    case 'all':
    default:
      return true;
  }
}

/** Strips the 7-day hourly series from list payloads (only the detail route needs it). */
function trim(entry: ScoredCoin): ScoredCoin {
  return {
    ...entry,
    coin: { ...entry.coin, sparkline7d: null },
  };
}

export async function GET(request: NextRequest) {
  try {
    const raw: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      if (value !== '') raw[key] = value;
    });

    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            message: 'Invalid query parameters.',
            code: 'invalid_query',
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const query = parsed.data;
    const snapshot = await getMarketSnapshot();

    const search = query.search.toLowerCase();
    const idFilter =
      query.ids && query.ids.trim().length > 0
        ? new Set(
            query.ids
              .split(',')
              .map((value) => value.trim().toLowerCase())
              .filter((value) => value.length > 0),
          )
        : null;

    let filtered = snapshot.scored.filter((entry) => {
      if (idFilter && !idFilter.has(entry.coin.id.toLowerCase())) return false;
      if (query.minScore > 0) {
        if (entry.score === null || entry.score < query.minScore) return false;
      }
      if (query.minVolumeUsd > 0) {
        const volume = entry.coin.volume24h;
        if (volume === null || volume < query.minVolumeUsd) return false;
      }
      if (!matchesChangeFilter(entry, query.change)) return false;
      if (search.length === 0) return true;
      return (
        entry.coin.id.toLowerCase().includes(search) ||
        entry.coin.symbol.toLowerCase().includes(search) ||
        entry.coin.name.toLowerCase().includes(search)
      );
    });

    filtered = filtered.sort((a, b) => compareEntries(a, b, query.sort, query.order));

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const page = Math.min(query.page, totalPages);
    const start = (page - 1) * query.pageSize;
    const coins = filtered.slice(start, start + query.pageSize).map(trim);

    const payload: CoinsResponse = {
      data: {
        coins,
        total,
        page,
        pageSize: query.pageSize,
        totalPages,
        filters: {
          search: query.search,
          sort: query.sort,
          order: query.order,
          minScore: query.minScore,
          minVolumeUsd: query.minVolumeUsd,
          changeFilter: query.change,
        },
      },
      meta: buildApiMeta({
        cache: snapshot.cache,
        provider: snapshot.provider,
        warnings: snapshot.warnings,
        generatedAt: snapshot.generatedAt,
      }),
    };

    return jsonOk(payload.data, payload.meta, coinsDataSchema);
  } catch (error) {
    return errorResponse(error, 'The screener data could not be loaded.');
  }
}
