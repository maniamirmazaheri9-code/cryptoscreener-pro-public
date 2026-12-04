// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  coinglassCooldown,
  fetchCoinglassNetFlow,
  isCoinglassConfigured,
  mapCoinglassHeatmap,
  mapCoinglassNetFlow,
  resetCoinglassCooldown,
} from '@/lib/coinglass';
import { liquidationHeatmapSchema, netFlowResultSchema } from '@/lib/types';

/** Shapes taken from the documented CoinGlass v4 responses. */
const NETFLOW_DATA = {
  symbol: 'BTC',
  taker_buy_volume_usd_1h: '837605603',
  taker_sell_volume_usd_1h: '1047497868',
  net_flow_usd_1h: '-209892266',
  taker_buy_volume_usd_24h: '19293005222',
  taker_sell_volume_usd_24h: '19744281557',
  net_flow_usd_24h: '-451276335',
};

const Y_AXIS = [90, 95, 98, 100, 102, 105, 110];
const CANDLES = Array.from({ length: 20 }, (_, index) => [
  1_700_000_000 + index * 3_600,
  '100',
  '101',
  '99',
  '101',
  '1000000',
]);
/** Last candle closes at 101, so 98/100 are long liquidations and 102/105 shorts. */
const POINTS: number[][] = [
  [19, 2, 500],
  [19, 3, 400],
  [18, 4, 300],
  [19, 5, 200],
  // Outside the recent-column window: must be ignored.
  [2, 4, 9999],
  // Outside the ±60% price band: must be ignored.
  [19, 0, 4242],
];

afterEach(() => {
  vi.unstubAllGlobals();
  resetCoinglassCooldown();
});

describe('CoinGlass provider configuration', () => {
  it('stays disabled without an API key', () => {
    expect(isCoinglassConfigured()).toBe(false);
    expect(coinglassCooldown().active).toBe(false);
  });
});

describe('CoinGlass net flow mapping', () => {
  it('maps documented window fields and labels the source', () => {
    const result = mapCoinglassNetFlow(NETFLOW_DATA, {
      symbol: 'BTC',
      coinId: 'bitcoin',
      timeframe: '24h',
    });

    expect(netFlowResultSchema.safeParse(result).success).toBe(true);
    expect(result.available).toBe(true);
    expect(result.source).toBe('coinglass-futures');
    expect(result.exchange).toBe('CoinGlass');
    expect(result.inflowUsd).toBe(19_293_005_222);
    expect(result.outflowUsd).toBe(19_744_281_557);
    expect(result.netUsd).toBe(-451_276_335);
    // CoinGlass reports window totals only: no invented series.
    expect(result.series).toEqual([]);
  });

  it('reports missing windows instead of zeroes', () => {
    const result = mapCoinglassNetFlow(
      { symbol: 'BTC', taker_buy_volume_usd_1h: null },
      { symbol: 'BTC', coinId: 'bitcoin', timeframe: '7d' },
    );

    expect(result.available).toBe(false);
    expect(result.reason).toMatch(/7d/);
    expect(netFlowResultSchema.safeParse(result).success).toBe(true);
  });
});

describe('CoinGlass heatmap mapping', () => {
  const params = { pair: 'BTCUSDT', coinId: 'bitcoin', range: '24h' };

  it('aggregates recent model intensity into price levels', () => {
    const heatmap = mapCoinglassHeatmap(
      { y_axis: Y_AXIS, price_candlesticks: CANDLES, liquidation_leverage_data: POINTS },
      params,
    );

    expect(liquidationHeatmapSchema.safeParse(heatmap).success).toBe(true);
    expect(heatmap.available).toBe(true);
    expect(heatmap.provider).toBe('CoinGlass');
    expect(heatmap.model).toBe('coinglass-model1');
    expect(heatmap.currentPrice).toBe(101);
    expect(heatmap.providerNote).toMatch(/Model 1/);

    const prices = heatmap.levels.map((level) => level.price);
    expect(prices).toEqual([98, 100, 102, 105]);
    expect(heatmap.levels[0]?.intensity).toBe(100);
    expect(heatmap.levels.map((level) => level.intensity)).toEqual([100, 80, 60, 40]);

    const levelAt = (price: number) => heatmap.levels.find((level) => level.price === price);
    expect(levelAt(98)?.side).toBe('long');
    expect(levelAt(100)?.side).toBe('long');
    expect(levelAt(102)?.side).toBe('short');
    expect(levelAt(105)?.side).toBe('short');
    // CoinGlass aggregates every leverage tier.
    expect(heatmap.levels.every((level) => level.leverage === 0)).toBe(true);
    expect(heatmap.levels.every((level) => Math.abs(level.distancePercent) <= 60)).toBe(true);
  });

  it('returns an honest unavailable payload without usable model data', () => {
    const heatmap = mapCoinglassHeatmap({ y_axis: [], price_candlesticks: [] }, params);
    expect(heatmap.available).toBe(false);
    expect(heatmap.levels).toEqual([]);
    expect(heatmap.reason).toBeTruthy();
    expect(liquidationHeatmapSchema.safeParse(heatmap).success).toBe(true);
  });
});

describe('CoinGlass HTTP failures', () => {
  beforeEach(() => {
    resetCoinglassCooldown();
  });

  it('maps a plan rejection to an explicit reason and backs off', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      headers: new Headers(),
      text: async () => '',
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchCoinglassNetFlow({
      symbol: 'BTC',
      coinId: 'bitcoin',
      timeframe: '24h',
    });

    expect(first.available).toBe(false);
    expect(first.reason).toMatch(/plan/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const cooldown = coinglassCooldown();
    expect(cooldown.active).toBe(true);

    // While backed off, CoinGlass is skipped entirely.
    const second = await fetchCoinglassNetFlow({
      symbol: 'BTC',
      coinId: 'bitcoin',
      timeframe: '24h',
    });
    expect(second.available).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
