import type { NextRequest } from 'next/server';
import {
  binancePairFor,
  getLiquidationHeatmapCached,
  MAJOR_SYMBOLS,
  unavailableHeatmap,
} from '@/lib/binance';
import { buildApiMeta, errorResponse, jsonOk } from '@/lib/api-helpers';
import { getMarketSnapshot } from '@/lib/market-service';
import { liquidationHeatmapDataSchema } from '@/lib/types';
import type { Coin, LiquidationHeatmap, LiquidationHeatmapResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const requested = (request.nextUrl.searchParams.get('coin') ?? 'BTC').trim() || 'BTC';
    const snapshot = await getMarketSnapshot();

    const upper = requested.toUpperCase();
    const coin: Coin | null =
      snapshot.coins.find((entry) => entry.symbol.toUpperCase() === upper) ??
      snapshot.coins.find((entry) => entry.id.toLowerCase() === requested.toLowerCase()) ??
      null;

    const baseSymbol = coin ? coin.symbol.toUpperCase() : upper;
    const pair = binancePairFor(baseSymbol);

    let heatmap: LiquidationHeatmap;
    if (pair) {
      heatmap = await getLiquidationHeatmapCached({ pair, coinId: coin?.id ?? null });
    } else {
      heatmap = unavailableHeatmap(
        null,
        coin?.id ?? null,
        `No Binance USDT spot pair exists for "${baseSymbol}", so a liquidation estimate cannot be derived.`,
      );
    }

    const majors = MAJOR_SYMBOLS.map((symbol) => {
      const match = snapshot.coins.find((entry) => entry.symbol.toUpperCase() === symbol);
      return match
        ? { id: match.id, symbol: symbol, name: match.name }
        : { id: symbol.toLowerCase(), symbol, name: symbol };
    });

    const payload: LiquidationHeatmapResponse = {
      data: { default: heatmap, majors },
      meta: buildApiMeta({
        cache: snapshot.cache,
        provider: `${snapshot.provider} + binance:klines`,
        warnings: snapshot.warnings,
        generatedAt: snapshot.generatedAt,
      }),
    };

    return jsonOk(payload.data, payload.meta, liquidationHeatmapDataSchema);
  } catch (error) {
    return errorResponse(error, 'The liquidation heatmap could not be estimated.');
  }
}
