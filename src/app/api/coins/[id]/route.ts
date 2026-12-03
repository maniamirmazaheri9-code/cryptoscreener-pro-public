import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  binancePairFor,
  getLiquidationHeatmapCached,
  getNetFlowCached,
  getWhaleTradesCached,
  unavailableHeatmap,
  unavailableNetFlow,
  unavailableWhaleTrades,
} from '@/lib/binance';
import { buildApiMeta, errorResponse, jsonError, jsonOk } from '@/lib/api-helpers';
import { computeIndicators } from '@/lib/indicators';
import { findScoredCoin, getCoinHistory, type HistoryBundle } from '@/lib/market-service';
import { findBenchmark } from '@/lib/scoring';
import { resolveStrategy } from '@/lib/strategies';
import { selectPicks } from '@/lib/strategy-selection';
import { coinDetailDataSchema } from '@/lib/types';
import type { CacheMeta, CoinDetailResponse, Weights } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const HISTORY_DAYS = 90;

const detailQuerySchema = z.object({
  strategy: z.string().max(40).optional(),
  count: z.coerce.number().int().min(10).max(20).optional(),
  minScore: z.coerce.number().min(0).max(100).optional(),
  minVolumeUsd: z.coerce.number().min(0).optional(),
  momentum: z.coerce.number().min(0).max(100).optional(),
  relativeVolume: z.coerce.number().min(0).max(100).optional(),
  trend: z.coerce.number().min(0).max(100).optional(),
  relativeStrength: z.coerce.number().min(0).max(100).optional(),
  liquidity: z.coerce.number().min(0).max(100).optional(),
  volatility: z.coerce.number().min(0).max(100).optional(),
});

function unavailableHistory(reason: string): HistoryBundle {
  const cache: CacheMeta = {
    hit: false,
    stale: false,
    ageSeconds: 0,
    ttlSeconds: 0,
    fetchedAt: new Date().toISOString(),
    source: 'history:unavailable',
  };
  return {
    history: [],
    indicators: computeIndicators([]),
    cache,
    source: reason,
  };
}

export async function GET(request: NextRequest, context: { params: { id: string } }) {
  try {
    const rawQuery: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      if (value !== '') rawQuery[key] = value;
    });
    const parsedQuery = detailQuerySchema.safeParse(rawQuery);
    if (!parsedQuery.success) {
      return jsonError('Invalid detail query parameters.', 400, 'invalid_query', parsedQuery.error.flatten());
    }
    const query = parsedQuery.data;
    const identifier = decodeURIComponent(context.params.id ?? '').trim();
    if (!identifier) return jsonError('A coin identifier is required.', 400, 'invalid_request');

    const found = await findScoredCoin(identifier);
    if (!found) {
      return jsonError(
        `"${identifier}" is not in the current top-250 snapshot. Only screened coins have a detail page.`,
        404,
        'coin_not_found',
      );
    }

    const { snapshot, scored } = found;
    const coin = scored.coin;
    const warnings = [...snapshot.warnings];

    let historyBundle: HistoryBundle;
    try {
      historyBundle = await getCoinHistory(coin.id, HISTORY_DAYS);
    } catch {
      historyBundle = unavailableHistory('history:upstream_error');
      warnings.push(
        'Historical price data could not be retrieved, so technical indicators are unavailable on this page.',
      );
    }

    const pair = binancePairFor(coin.symbol);
    const noPairReason = pair
      ? null
      : `No Binance USDT spot pair is derivable from the symbol "${coin.symbol.toUpperCase()}", so exchange-level data is unavailable for this coin.`;

    const [netFlow, whaleTrades, liquidation] = await Promise.all([
      pair
        ? getNetFlowCached({ pair, coinId: coin.id, timeframe: '24h' })
        : Promise.resolve(
            unavailableNetFlow(null, coin.id, '24h', noPairReason ?? 'Unavailable.'),
          ),
      pair
        ? getWhaleTradesCached({ pair, coinId: coin.id })
        : Promise.resolve(unavailableWhaleTrades(null, coin.id, noPairReason ?? 'Unavailable.')),
      pair
        ? getLiquidationHeatmapCached({ pair, coinId: coin.id })
        : Promise.resolve(unavailableHeatmap(null, coin.id, noPairReason ?? 'Unavailable.')),
    ]);

    const customWeights: Partial<Weights> = {};
    if (query.momentum !== undefined) customWeights.momentum = query.momentum;
    if (query.relativeVolume !== undefined) customWeights.relativeVolume = query.relativeVolume;
    if (query.trend !== undefined) customWeights.trend = query.trend;
    if (query.relativeStrength !== undefined) customWeights.relativeStrength = query.relativeStrength;
    if (query.liquidity !== undefined) customWeights.liquidity = query.liquidity;
    if (query.volatility !== undefined) customWeights.volatility = query.volatility;

    const strategy = resolveStrategy(query.strategy ?? 'balanced', {
      selectCount: query.count ?? null,
      minScore: query.minScore ?? null,
      minVolumeUsd: query.minVolumeUsd ?? null,
      customWeights: Object.keys(customWeights).length > 0 ? customWeights : null,
    });
    const btc = findBenchmark(snapshot.coins);
    const picks = selectPicks(snapshot.scored, strategy, { btc });
    const pick = picks.find((entry) => entry.coinId === coin.id) ?? null;

    const payload: CoinDetailResponse = {
      data: {
        scored,
        history: historyBundle.history,
        indicators: historyBundle.indicators,
        historyDays: HISTORY_DAYS,
        pick,
        strategy: { id: strategy.id, name: strategy.name, version: strategy.version },
        netFlow,
        whaleTrades,
        liquidation,
        ai: null,
      },
      meta: buildApiMeta({
        cache: snapshot.cache,
        provider: snapshot.provider,
        warnings,
        generatedAt: snapshot.generatedAt,
      }),
    };

    return jsonOk(payload.data, payload.meta, coinDetailDataSchema);
  } catch (error) {
    return errorResponse(error, 'The coin detail could not be loaded.');
  }
}
