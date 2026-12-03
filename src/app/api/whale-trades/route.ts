import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  binancePairFor,
  getWhaleTradesCached,
  MAJOR_SYMBOLS,
  unavailableWhaleTrades,
} from '@/lib/binance';
import { buildApiMeta, errorResponse, jsonError, jsonOk, parseList } from '@/lib/api-helpers';
import { getMarketSnapshot } from '@/lib/market-service';
import { whaleTradesDataSchema } from '@/lib/types';
import type { Coin, WhaleTrade, WhaleTradesResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const querySchema = z.object({
  coins: z.string().max(400).optional(),
  minUsd: z.coerce.number().min(0).optional(),
  limit: z.coerce.number().int().min(5).max(60).optional().default(40),
});

interface Target {
  coinId: string | null;
  baseSymbol: string;
  coin: Coin | null;
}

function resolveTargets(identifiers: string[], coins: Coin[]): Target[] {
  const bySymbol = new Map<string, Coin>();
  const byId = new Map<string, Coin>();
  for (const coin of coins) {
    bySymbol.set(coin.symbol.toUpperCase(), coin);
    byId.set(coin.id.toLowerCase(), coin);
  }

  const seen = new Set<string>();
  const targets: Target[] = [];

  for (const identifier of identifiers) {
    const upper = identifier.toUpperCase();
    const coin = bySymbol.get(upper) ?? byId.get(identifier.toLowerCase()) ?? null;
    const symbol = coin ? coin.symbol.toUpperCase() : upper;
    if (seen.has(symbol)) continue;
    seen.add(symbol);
    targets.push({ coinId: coin?.id ?? null, baseSymbol: symbol, coin });
  }

  return targets;
}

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
    const snapshot = await getMarketSnapshot();
    const requested = parseList(query.coins ?? null);
    const identifiers = requested.length > 0 ? requested.slice(0, 10) : MAJOR_SYMBOLS.slice(0, 6);
    const targets = resolveTargets(identifiers, snapshot.coins);

    const results = await Promise.all(
      targets.map(async (target) => {
        const pair = binancePairFor(target.baseSymbol);
        if (!pair) {
          const reason = target.coin
            ? `${target.baseSymbol} has no Binance USDT spot pair, so whale trades are unavailable.`
            : `No Binance USDT spot pair exists for "${target.baseSymbol}".`;
          return unavailableWhaleTrades(null, target.coinId, reason);
        }
        return getWhaleTradesCached({
          pair,
          coinId: target.coinId,
          minUsd: query.minUsd,
        });
      }),
    );

    const trades: WhaleTrade[] = results
      .flatMap((result) => result.trades)
      .sort((a, b) => b.notional - a.notional)
      .slice(0, query.limit);

    const payload: WhaleTradesResponse = {
      data: {
        trades,
        symbols: results.map((result) => ({
          coinId: result.coinId,
          baseSymbol: result.baseSymbol,
          pair: result.pair,
          available: result.available,
          reason: result.reason,
          tradeCount: result.trades.length,
        })),
        updatedAt: new Date().toISOString(),
      },
      meta: buildApiMeta({
        cache: snapshot.cache,
        provider: `${snapshot.provider} + binance:aggTrades`,
        warnings: snapshot.warnings,
        generatedAt: snapshot.generatedAt,
      }),
    };

    return jsonOk(payload.data, payload.meta, whaleTradesDataSchema);
  } catch (error) {
    return errorResponse(error, 'Whale trades could not be loaded.');
  }
}
