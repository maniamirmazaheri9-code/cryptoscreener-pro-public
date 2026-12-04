// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/coinglass', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/coinglass')>();
  return {
    ...actual,
    isCoinglassConfigured: vi.fn(() => false),
    getCoinglassNetFlowCached: vi.fn(),
    getCoinglassHeatmapCached: vi.fn(),
  };
});

vi.mock('@/lib/binance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/binance')>();
  return {
    ...actual,
    getNetFlowCached: vi.fn(),
    getLiquidationHeatmapCached: vi.fn(),
  };
});

import {
  describeHeatmapProvider,
  describeNetFlowProvider,
  resolveHeatmap,
  resolveNetFlow,
} from '@/lib/advanced';
import { getLiquidationHeatmapCached, getNetFlowCached } from '@/lib/binance';
import {
  getCoinglassHeatmapCached,
  getCoinglassNetFlowCached,
  isCoinglassConfigured,
  mapCoinglassHeatmap,
} from '@/lib/coinglass';
import type { LiquidationHeatmap, NetFlowResult, NetFlowTimeframe } from '@/lib/types';

function binanceFlow(available: boolean): NetFlowResult {
  return {
    available,
    reason: available ? null : 'Binance is unreachable.',
    coinId: 'bitcoin',
    baseSymbol: 'BTC',
    pair: 'BTCUSDT',
    exchange: 'Binance',
    timeframe: '24h',
    source: 'binance-spot',
    inflowUsd: available ? 100 : 0,
    outflowUsd: available ? 40 : 0,
    netUsd: available ? 60 : 0,
    series: [],
    updatedAt: new Date().toISOString(),
    method: 'Binance spot taker flow.',
  };
}

function coinglassFlow(available: boolean): NetFlowResult {
  return {
    ...binanceFlow(available),
    exchange: 'CoinGlass',
    source: 'coinglass-futures',
    reason: available ? null : 'CoinGlass plan does not include net flow.',
  };
}

function binanceHeatmap(note: string | null): LiquidationHeatmap {
  return {
    available: true,
    reason: null,
    coinId: 'bitcoin',
    baseSymbol: 'BTC',
    pair: 'BTCUSDT',
    exchange: 'Binance',
    provider: 'Binance',
    model: 'binance-volume-estimate',
    providerNote: note,
    currentPrice: 100_000,
    levels: [],
    priceBuckets: [],
    method: 'Estimated from real traded volume.',
    disclaimer: 'Estimated only.',
    updatedAt: new Date().toISOString(),
  };
}

const target = { pair: 'BTCUSDT', symbol: 'BTC', coinId: 'bitcoin' };

async function flow(timeframe: NetFlowTimeframe = '24h') {
  return resolveNetFlow({ ...target, timeframe });
}

describe('advanced data resolution', () => {
  beforeEach(() => {
    vi.mocked(isCoinglassConfigured).mockReturnValue(false);
    vi.mocked(getNetFlowCached).mockResolvedValue(binanceFlow(true));
    vi.mocked(getCoinglassNetFlowCached).mockResolvedValue(coinglassFlow(true));
    vi.mocked(getLiquidationHeatmapCached).mockResolvedValue(binanceHeatmap(null));
    vi.mocked(getCoinglassHeatmapCached).mockResolvedValue(
      mapCoinglassHeatmap(
        {
          y_axis: [95, 100],
          price_candlesticks: [[1_700_000_000, '100', '101', '99', '101', '1000']],
          liquidation_leverage_data: [[0, 0, 10]],
        },
        { pair: 'BTCUSDT', coinId: 'bitcoin', range: '24h' },
      ),
    );
  });

  it('uses the keyless Binance flow when CoinGlass is not configured', async () => {
    const result = await flow();
    expect(result.source).toBe('binance-spot');
    expect(getCoinglassNetFlowCached).not.toHaveBeenCalled();
  });

  it('prefers CoinGlass flow when it is configured and has data', async () => {
    vi.mocked(isCoinglassConfigured).mockReturnValue(true);
    const result = await flow();
    expect(result.source).toBe('coinglass-futures');
    expect(result.available).toBe(true);
  });

  it('falls back to Binance when CoinGlass has no data', async () => {
    vi.mocked(isCoinglassConfigured).mockReturnValue(true);
    vi.mocked(getCoinglassNetFlowCached).mockResolvedValue(coinglassFlow(false));

    const result = await flow();
    expect(result.source).toBe('binance-spot');
    expect(result.available).toBe(true);
  });

  it('reports both reasons when neither provider can answer', async () => {
    vi.mocked(isCoinglassConfigured).mockReturnValue(true);
    vi.mocked(getCoinglassNetFlowCached).mockResolvedValue(coinglassFlow(false));
    vi.mocked(getNetFlowCached).mockResolvedValue(binanceFlow(false));

    const result = await flow();
    expect(result.available).toBe(false);
    expect(result.reason).toMatch(/Binance is unreachable/);
    expect(result.reason).toMatch(/CoinGlass plan/);
  });

  it('explains why a heatmap is an estimate when CoinGlass is off', async () => {
    const heatmap = await resolveHeatmap(target);
    expect(heatmap.model).toBe('binance-volume-estimate');
    expect(heatmap.providerNote).toMatch(/not configured/i);
    expect(getCoinglassHeatmapCached).not.toHaveBeenCalled();
  });

  it('returns the CoinGlass heatmap model when available', async () => {
    vi.mocked(isCoinglassConfigured).mockReturnValue(true);
    const heatmap = await resolveHeatmap(target);
    expect(heatmap.model).toBe('coinglass-model1');
    expect(heatmap.provider).toBe('CoinGlass');
  });

  it('falls back to the estimate and says why when CoinGlass fails', async () => {
    vi.mocked(isCoinglassConfigured).mockReturnValue(true);
    vi.mocked(getCoinglassHeatmapCached).mockResolvedValue({
      ...binanceHeatmap(null),
      available: false,
      model: 'coinglass-model1',
      provider: 'CoinGlass',
      reason: 'This CoinGlass endpoint is not included in the subscribed API plan (HTTP 403).',
    });

    const heatmap = await resolveHeatmap(target);
    expect(heatmap.model).toBe('binance-volume-estimate');
    expect(heatmap.available).toBe(true);
    expect(heatmap.providerNote).toMatch(/CoinGlass did not return a heatmap/);
  });

  it('labels providers for the API meta string', async () => {
    expect(describeNetFlowProvider([await flow()])).toBe('binance:klines');
    const coinglassResult = coinglassFlow(true);
    expect(describeNetFlowProvider([coinglassResult])).toBe('coinglass:futures-netflow');
    expect(describeHeatmapProvider(binanceHeatmap(null))).toBe('binance:klines');
    expect(
      describeHeatmapProvider({
        ...binanceHeatmap(null),
        model: 'coinglass-model1',
        provider: 'CoinGlass',
      }),
    ).toBe('coinglass:heatmap-model1');
  });
});
