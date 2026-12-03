import { describe, expect, it } from 'vitest';
import { mapMarketRow } from '@/lib/providers/coingecko';

const validRow = {
  id: 'sample-coin',
  symbol: 'sample',
  name: 'Sample Coin',
  current_price: 12,
  market_cap: 1_000_000,
  market_cap_rank: 100,
  fully_diluted_valuation: 2_000_000,
  total_volume: 50_000,
  high_24h: 13,
  low_24h: 11,
  price_change_24h: 1,
  price_change_percentage_24h: 2,
  price_change_percentage_1h_in_currency: 0.1,
  price_change_percentage_24h_in_currency: 2,
  price_change_percentage_7d_in_currency: 4,
  price_change_percentage_30d_in_currency: 8,
  circulating_supply: 10_000,
  total_supply: 20_000,
  max_supply: 30_000,
  ath: 20,
  ath_change_percentage: -40,
  atl: 1,
  atl_change_percentage: 1100,
  last_updated: '2025-01-01T00:00:00.000Z',
  sparkline_in_7d: { price: [10, 11, 12] },
};

describe('CoinGecko market field states', () => {
  it('preserves missing, null, zero, invalid and usable states independently', () => {
    const { total_volume: _omitted, ...withoutVolume } = validRow;
    const coin = mapMarketRow({
      ...withoutVolume,
      current_price: 0,
      market_cap: null,
      high_24h: 'not-a-number',
    });

    expect(coin.price).toBeNull();
    expect(coin.marketCap).toBeNull();
    expect(coin.volume24h).toBeNull();
    expect(coin.high24h).toBeNull();
    expect(coin.dataStates?.current_price).toBe('zero');
    expect(coin.dataStates?.market_cap).toBe('null');
    expect(coin.dataStates?.total_volume).toBe('missing');
    expect(coin.dataStates?.high_24h).toBe('invalid');
    expect(coin.dataStates?.fully_diluted_valuation).toBe('available');
  });
});
