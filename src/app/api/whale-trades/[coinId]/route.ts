import { z } from 'zod';
import {
  binancePairFor,
  getWhaleTradesCached,
  unavailableWhaleTrades,
} from '@/lib/binance';
import { buildApiMeta, errorResponse, jsonError, jsonOk } from '@/lib/api-helpers';
import { findScoredCoin } from '@/lib/market-service';
import { whaleTradesResultSchema } from '@/lib/types';
import type { ApiMeta, WhaleTradesResult } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export interface CoinWhaleTradesResponse {
  coin: { id: string; symbol: string; name: string; price: number | null };
  whaleTrades: WhaleTradesResult;
}

const coinWhaleTradesResponseSchema = z.object({
  coin: z.object({
    id: z.string(),
    symbol: z.string(),
    name: z.string(),
    price: z.number().nullable(),
  }),
  whaleTrades: whaleTradesResultSchema,
});

export async function GET(_request: Request, context: { params: { coinId: string } }) {
  try {
    const identifier = decodeURIComponent(context.params.coinId ?? '').trim();
    if (!identifier) return jsonError('A coin identifier is required.', 400, 'invalid_request');

    const found = await findScoredCoin(identifier);
    if (!found) {
      return jsonError(
        `"${identifier}" is not in the current top-250 snapshot, so its whale trades cannot be resolved.`,
        404,
        'coin_not_found',
      );
    }

    const coin = found.scored.coin;
    const pair = binancePairFor(coin.symbol);
    const whaleTrades = pair
      ? await getWhaleTradesCached({ pair, coinId: coin.id })
      : unavailableWhaleTrades(
          null,
          coin.id,
          `No Binance USDT spot pair is derivable from "${coin.symbol.toUpperCase()}", so whale trades are unavailable for this coin.`,
        );

    const meta: ApiMeta = buildApiMeta({
      cache: found.snapshot.cache,
      provider: `${found.snapshot.provider} + binance:aggTrades`,
      warnings: found.snapshot.warnings,
      generatedAt: found.snapshot.generatedAt,
    });

    const payload: CoinWhaleTradesResponse = {
      coin: { id: coin.id, symbol: coin.symbol.toUpperCase(), name: coin.name, price: coin.price },
      whaleTrades,
    };

    return jsonOk(payload, meta, coinWhaleTradesResponseSchema);
  } catch (error) {
    return errorResponse(error, 'Whale trades for this coin could not be loaded.');
  }
}
