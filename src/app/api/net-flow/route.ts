import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  binancePairFor,
  getNetFlowCached,
  MAJOR_SYMBOLS,
  unavailableNetFlow,
} from '@/lib/binance';
import { buildApiMeta, errorResponse, jsonError, jsonOk, parseList } from '@/lib/api-helpers';
import { getMarketSnapshot } from '@/lib/market-service';
import { netFlowDataSchema } from '@/lib/types';
import type { Coin, NetFlowResponse, NetFlowTimeframe } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const querySchema = z.object({
  coins: z.string().max(400).optional(),
  timeframe: z.enum(['1h', '4h', '24h', '7d']).optional().default('24h'),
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
    const timeframe = query.timeframe as NetFlowTimeframe;
    const snapshot = await getMarketSnapshot();

    const bySymbol = new Map<string, Coin>();
    const byId = new Map<string, Coin>();
    for (const coin of snapshot.coins) {
      bySymbol.set(coin.symbol.toUpperCase(), coin);
      byId.set(coin.id.toLowerCase(), coin);
    }

    const requested = parseList(query.coins ?? null);
    const identifiers = requested.length > 0 ? requested.slice(0, 10) : MAJOR_SYMBOLS.slice(0, 6);

    const seen = new Set<string>();
    const targets: { coin: Coin | null; symbol: string }[] = [];
    for (const identifier of identifiers) {
      const upper = identifier.toUpperCase();
      const coin = bySymbol.get(upper) ?? byId.get(identifier.toLowerCase()) ?? null;
      const symbol = coin ? coin.symbol.toUpperCase() : upper;
      if (seen.has(symbol)) continue;
      seen.add(symbol);
      targets.push({ coin, symbol });
    }

    const items = await Promise.all(
      targets.map(async (target) => {
        const pair = binancePairFor(target.symbol);
        if (!pair) {
          return unavailableNetFlow(
            null,
            target.coin?.id ?? null,
            timeframe,
            `No Binance USDT spot pair exists for "${target.symbol}", so net flow is unavailable.`,
          );
        }
        return getNetFlowCached({ pair, coinId: target.coin?.id ?? null, timeframe });
      }),
    );

    const available = items.filter((item) => item.available);
    const totals = {
      inflowUsd: available.reduce((sum, item) => sum + item.inflowUsd, 0),
      outflowUsd: available.reduce((sum, item) => sum + item.outflowUsd, 0),
      netUsd: available.reduce((sum, item) => sum + item.netUsd, 0),
      availableCount: available.length,
    };

    const payload: NetFlowResponse = {
      data: { timeframe, items, totals, updatedAt: new Date().toISOString() },
      meta: buildApiMeta({
        cache: snapshot.cache,
        provider: `${snapshot.provider} + binance:klines`,
        warnings: snapshot.warnings,
        generatedAt: snapshot.generatedAt,
      }),
    };

    return jsonOk(payload.data, payload.meta, netFlowDataSchema);
  } catch (error) {
    return errorResponse(error, 'Net flow could not be loaded.');
  }
}
