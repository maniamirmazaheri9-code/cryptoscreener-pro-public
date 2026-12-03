import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { buildApiMeta, errorResponse, jsonError, jsonOk } from '@/lib/api-helpers';
import { getMarketSnapshot } from '@/lib/market-service';
import { findBenchmark, METHODOLOGY_VERSION } from '@/lib/scoring';
import { resolveStrategy } from '@/lib/strategies';
import { selectPicks } from '@/lib/strategy-selection';
import { strategyPicksDataSchema } from '@/lib/types';
import type { StrategyPicksResponse, Weights } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const querySchema = z.object({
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

export async function GET(request: NextRequest) {
  try {
    const raw: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      if (value !== '') raw[key] = value;
    });

    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) {
      return jsonError('Invalid query parameters.', 400, 'invalid_query', parsed.error.flatten());
    }

    const query = parsed.data;
    const customWeights: Partial<Weights> = {};
    if (query.momentum !== undefined) customWeights.momentum = query.momentum;
    if (query.relativeVolume !== undefined) customWeights.relativeVolume = query.relativeVolume;
    if (query.trend !== undefined) customWeights.trend = query.trend;
    if (query.relativeStrength !== undefined) {
      customWeights.relativeStrength = query.relativeStrength;
    }
    if (query.liquidity !== undefined) customWeights.liquidity = query.liquidity;
    if (query.volatility !== undefined) customWeights.volatility = query.volatility;

    const strategy = resolveStrategy(query.strategy, {
      selectCount: query.count ?? null,
      minScore: query.minScore ?? null,
      minVolumeUsd: query.minVolumeUsd ?? null,
      customWeights: Object.keys(customWeights).length > 0 ? customWeights : null,
    });

    const snapshot = await getMarketSnapshot();
    const btc = findBenchmark(snapshot.coins);
    const picks = selectPicks(snapshot.scored, strategy, { btc });

    const payload: StrategyPicksResponse = {
      data: {
        picks,
        strategy,
        methodologyVersion: METHODOLOGY_VERSION,
        universeSize: snapshot.scored.length,
        btc: btc
          ? {
              id: btc.id,
              symbol: btc.symbol.toUpperCase(),
              change7d: btc.change7d,
              change30d: btc.change30d,
              change24h: btc.change24h,
            }
          : null,
      },
      meta: buildApiMeta({
        cache: snapshot.cache,
        provider: snapshot.provider,
        warnings: snapshot.warnings,
        generatedAt: snapshot.generatedAt,
      }),
    };

    return jsonOk(payload.data, payload.meta, strategyPicksDataSchema);
  } catch (error) {
    return errorResponse(error, 'Strategy picks could not be computed.');
  }
}
