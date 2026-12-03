import { scoreUniverse } from '@/lib/scoring';
import type { Coin, ScoredCoin } from '@/lib/types';

export function makeSparkline(seed: number, drift = 0.0005, points = 168): number[] {
  const base = 10 + seed;
  return Array.from({ length: points }, (_, index) => {
    const wave = Math.sin((index + seed) / 7) * 0.012;
    return base * (1 + wave + index * drift);
  });
}

export function makeCoin(index: number, overrides: Partial<Coin> = {}): Coin {
  const price = 10 + index;
  return {
    id: index === 0 ? 'bitcoin' : `coin-${index}`,
    symbol: index === 0 ? 'btc' : `c${index}`,
    name: index === 0 ? 'Bitcoin' : `Coin ${index}`,
    image: null,
    price,
    marketCap: 100_000_000_000 / (index + 1),
    marketCapRank: index + 1,
    fullyDilutedValuation: null,
    volume24h: 5_000_000_000 / (index + 1),
    high24h: price * 1.04,
    low24h: price * 0.96,
    priceChange24h: 1,
    change1h: 0.4,
    change24h: index % 2 === 0 ? 2.4 : -1.6,
    change7d: 6 - index * 2,
    change30d: 12 - index * 3,
    circulatingSupply: 1_000_000,
    totalSupply: 2_000_000,
    maxSupply: null,
    ath: price * 3,
    athChangePercentage: -35,
    atl: price / 3,
    atlChangePercentage: 220,
    lastUpdated: new Date().toISOString(),
    sparkline7d: makeSparkline(index),
    provider: 'coingecko',
    ...overrides,
  };
}

export function makeUniverse(size = 6): Coin[] {
  return Array.from({ length: size }, (_, index) => makeCoin(index));
}

export function makeScoredUniverse(size = 6): ScoredCoin[] {
  return scoreUniverse(makeUniverse(size));
}

export function makeEmptyCoin(overrides: Partial<Coin> = {}): Coin {
  return {
    id: 'empty',
    symbol: 'emp',
    name: 'Empty Coin',
    image: null,
    price: null,
    marketCap: null,
    marketCapRank: null,
    fullyDilutedValuation: null,
    volume24h: null,
    high24h: null,
    low24h: null,
    priceChange24h: null,
    change1h: null,
    change24h: null,
    change7d: null,
    change30d: null,
    circulatingSupply: null,
    totalSupply: null,
    maxSupply: null,
    ath: null,
    athChangePercentage: null,
    atl: null,
    atlChangePercentage: null,
    lastUpdated: null,
    sparkline7d: null,
    provider: 'coingecko',
    ...overrides,
  };
}
