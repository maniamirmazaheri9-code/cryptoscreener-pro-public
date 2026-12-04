import type { NextRequest } from 'next/server';
import { describeHeatmapProvider, resolveHeatmap } from '@/lib/advanced';
import { binancePairFor, MAJOR_SYMBOLS } from '@/lib/binance';
import { buildApiMeta, errorResponse, jsonOk } from '@/lib/api-helpers';
import { getMarketSnapshot } from '@/lib/market-service';
import { liquidationHeatmapDataSchema } from '@/lib/types';
import type { Coin, LiquidationHeatmapResponse } from '@/lib/types';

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
    // CoinGlass Model 1 when it is configured and available, otherwise the
    // clearly labelled estimate derived from real Binance traded volume.
    const heatmap = await resolveHeatmap({
      pair: binancePairFor(baseSymbol),
      symbol: baseSymbol,
      coinId: coin?.id ?? null,
    });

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
        provider: `${snapshot.provider} + ${describeHeatmapProvider(heatmap)}`,
        warnings: snapshot.warnings,
        generatedAt: snapshot.generatedAt,
      }),
    };

    return jsonOk(payload.data, payload.meta, liquidationHeatmapDataSchema);
  } catch (error) {
    return errorResponse(error, 'The liquidation heatmap could not be estimated.');
  }
}
