import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { binancePairFor, getNetFlowCached, unavailableNetFlow } from '@/lib/binance';
import { buildApiMeta, errorResponse, jsonError, jsonOk } from '@/lib/api-helpers';
import { findScoredCoin } from '@/lib/market-service';
import { netFlowResultSchema } from '@/lib/types';
import type { ApiMeta, NetFlowResult, NetFlowTimeframe } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const querySchema = z.object({
  timeframe: z.enum(['1h', '4h', '24h', '7d']).optional().default('24h'),
});

const coinNetFlowResponseSchema = z.object({
  coin: z.object({
    id: z.string(),
    symbol: z.string(),
    name: z.string(),
    price: z.number().nullable(),
  }),
  netFlow: netFlowResultSchema,
});

export interface CoinNetFlowResponse {
  coin: { id: string; symbol: string; name: string; price: number | null };
  netFlow: NetFlowResult;
}

export async function GET(request: NextRequest, context: { params: { coinId: string } }) {
  try {
    const identifier = decodeURIComponent(context.params.coinId ?? '').trim();
    if (!identifier) return jsonError('A coin identifier is required.', 400, 'invalid_request');

    const parsed = querySchema.safeParse({
      timeframe: request.nextUrl.searchParams.get('timeframe') ?? undefined,
    });
    if (!parsed.success) {
      return jsonError('Invalid timeframe.', 400, 'invalid_query', parsed.error.flatten());
    }
    const timeframe: NetFlowTimeframe = parsed.data.timeframe;

    const found = await findScoredCoin(identifier);
    if (!found) {
      return jsonError(
        `"${identifier}" is not in the current top-250 snapshot, so its net flow cannot be resolved.`,
        404,
        'coin_not_found',
      );
    }

    const coin = found.scored.coin;
    const pair = binancePairFor(coin.symbol);
    const netFlow = pair
      ? await getNetFlowCached({ pair, coinId: coin.id, timeframe })
      : unavailableNetFlow(
          null,
          coin.id,
          timeframe,
          `No Binance USDT spot pair is derivable from "${coin.symbol.toUpperCase()}", so net flow is unavailable for this coin.`,
        );

    const meta: ApiMeta = buildApiMeta({
      cache: found.snapshot.cache,
      provider: `${found.snapshot.provider} + binance:klines`,
      warnings: found.snapshot.warnings,
      generatedAt: found.snapshot.generatedAt,
    });

    const payload: CoinNetFlowResponse = {
      coin: { id: coin.id, symbol: coin.symbol.toUpperCase(), name: coin.name, price: coin.price },
      netFlow,
    };

    return jsonOk(payload, meta, coinNetFlowResponseSchema);
  } catch (error) {
    return errorResponse(error, 'Net flow for this coin could not be loaded.');
  }
}
