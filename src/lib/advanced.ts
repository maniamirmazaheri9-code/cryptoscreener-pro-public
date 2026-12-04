/**
 * Advanced-data resolution.
 *
 * One place decides which provider answers a request:
 *   - Net flow: CoinGlass futures net flow when a key is configured and the plan
 *     covers the endpoint, otherwise the keyless Binance spot taker flow.
 *   - Liquidation heatmap: CoinGlass Model 1 when available, otherwise the
 *     clearly labelled local estimate built from real Binance traded volume.
 *
 * Whale trades always come from Binance aggregated trades: that is the only
 * source in this app that reports real executed prints with side, size, price,
 * exchange and timestamp. Nothing is ever synthesised to fill a gap.
 */

import {
  getLiquidationHeatmapCached,
  getNetFlowCached,
  unavailableHeatmap,
  unavailableNetFlow,
} from '@/lib/binance';
import {
  getCoinglassHeatmapCached,
  getCoinglassNetFlowCached,
  isCoinglassConfigured,
} from '@/lib/coinglass';
import type { LiquidationHeatmap, NetFlowResult, NetFlowTimeframe } from '@/lib/types';

export interface NetFlowTarget {
  /** Binance spot pair, or `null` when the symbol has no derivable USDT pair. */
  pair: string | null;
  symbol: string;
  coinId: string | null;
  timeframe: NetFlowTimeframe;
}

function binanceNetFlow(target: NetFlowTarget): Promise<NetFlowResult> {
  if (!target.pair) {
    return Promise.resolve(
      unavailableNetFlow(
        null,
        target.coinId,
        target.timeframe,
        `No Binance USDT spot pair is derivable from "${target.symbol.toUpperCase()}", so a keyless flow reading is unavailable.`,
      ),
    );
  }
  return getNetFlowCached({
    pair: target.pair,
    coinId: target.coinId,
    timeframe: target.timeframe,
  });
}

/** CoinGlass first when configured, Binance spot taker flow otherwise. */
export async function resolveNetFlow(target: NetFlowTarget): Promise<NetFlowResult> {
  if (!isCoinglassConfigured()) return binanceNetFlow(target);

  const coinglass = await getCoinglassNetFlowCached({
    symbol: target.symbol,
    coinId: target.coinId,
    timeframe: target.timeframe,
  });
  if (coinglass.available) return coinglass;

  const fallback = await binanceNetFlow(target);
  if (fallback.available) return fallback;

  return {
    ...fallback,
    reason: `${fallback.reason ?? 'No flow data was returned.'} CoinGlass also reported nothing: ${
      coinglass.reason ?? 'no data'
    }`,
  };
}

export interface HeatmapTarget {
  pair: string | null;
  symbol: string;
  coinId: string | null;
}

const NOT_CONFIGURED_NOTE =
  'CoinGlass is not configured on this deployment, so this is a local estimate from real Binance traded volume. Set COINGLASS_API_KEY (Professional plan) for CoinGlass Model 1 clusters.';

async function binanceHeatmap(
  target: HeatmapTarget,
  providerNote: string | null,
): Promise<LiquidationHeatmap> {
  if (!target.pair) {
    return {
      ...unavailableHeatmap(
        null,
        target.coinId,
        `No Binance USDT spot pair is derivable from "${target.symbol.toUpperCase()}", so a liquidation estimate cannot be derived.`,
      ),
      providerNote,
    };
  }
  const result = await getLiquidationHeatmapCached({
    pair: target.pair,
    coinId: target.coinId,
  });
  return { ...result, providerNote };
}

/** CoinGlass Model 1 first when available, the labelled Binance estimate otherwise. */
export async function resolveHeatmap(target: HeatmapTarget): Promise<LiquidationHeatmap> {
  if (!isCoinglassConfigured() || !target.pair) {
    return binanceHeatmap(target, NOT_CONFIGURED_NOTE);
  }

  const coinglass = await getCoinglassHeatmapCached({
    pair: target.pair,
    coinId: target.coinId,
  });
  if (coinglass.available) return coinglass;

  return binanceHeatmap(
    target,
    `CoinGlass did not return a heatmap (${coinglass.reason ?? 'no data'}), so this is a local estimate from real Binance traded volume.`,
  );
}

/** Compact provider label for the API `meta.provider` string. */
export function describeNetFlowProvider(results: NetFlowResult[]): string {
  return results.some((item) => item.available && item.source === 'coinglass-futures')
    ? 'coinglass:futures-netflow'
    : 'binance:klines';
}

export function describeHeatmapProvider(result: LiquidationHeatmap): string {
  return result.model === 'coinglass-model1' ? 'coinglass:heatmap-model1' : 'binance:klines';
}
