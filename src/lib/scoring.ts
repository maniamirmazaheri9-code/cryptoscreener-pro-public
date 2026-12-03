import { logSlopePercentPerStep } from '@/lib/indicators';
import type {
  Coin,
  DataQuality,
  Factor,
  FactorKey,
  MarketValueState,
  ScoredCoin,
  Weights,
} from '@/lib/types';
import {
  clamp,
  logistic,
  mean,
  percentileRank,
  round,
  standardDeviation,
  toNumberOrNull,
} from '@/lib/utils';

export const METHODOLOGY_VERSION = '1.2.0';

export const FACTOR_KEYS: FactorKey[] = [
  'momentum',
  'relativeVolume',
  'trend',
  'relativeStrength',
  'liquidity',
  'volatility',
];

export const FACTOR_LABELS: Record<FactorKey, string> = {
  momentum: 'Momentum',
  relativeVolume: 'Relative Volume',
  trend: 'Trend',
  relativeStrength: 'Relative Strength vs BTC',
  liquidity: 'Liquidity',
  volatility: 'Volatility Penalty',
};

/** Default (methodology) weights, in percent. They sum to 100. */
export const BASE_WEIGHTS: Weights = {
  momentum: 25,
  relativeVolume: 20,
  trend: 20,
  relativeStrength: 20,
  liquidity: 10,
  volatility: 5,
};

/** Below this share of configured weight the score is marked `insufficient`. */
export const MIN_COVERAGE = 0.6;

/** Market rows older than this are flagged as stale. */
export const STALE_MINUTES = 15;

const THIN_VOLUME_USD = 100_000;
const MIN_DEPTH_VOLUME_USD = 250_000;

export interface UniverseStats {
  turnoverSorted: number[];
  logVolumeSorted: number[];
  size: number;
}

/** 24h turnover = volume ÷ market cap. `null` when either input is unusable. */
export function turnoverOf(coin: Coin): number | null {
  const volume = coin.volume24h;
  const marketCap = coin.marketCap;
  if (volume === null || marketCap === null) return null;
  if (!Number.isFinite(volume) || !Number.isFinite(marketCap)) return null;
  if (volume <= 0 || marketCap <= 0) return null;
  return volume / marketCap;
}

export function buildUniverseStats(coins: Coin[]): UniverseStats {
  const turnover: number[] = [];
  const logVolume: number[] = [];
  for (const coin of coins) {
    const value = turnoverOf(coin);
    if (value !== null) turnover.push(value);
    if (coin.volume24h !== null && coin.volume24h > 0) {
      logVolume.push(Math.log10(coin.volume24h));
    }
  }
  turnover.sort((a, b) => a - b);
  logVolume.sort((a, b) => a - b);
  return { turnoverSorted: turnover, logVolumeSorted: logVolume, size: coins.length };
}

function unavailableFactor(
  key: FactorKey,
  rawValue: number | null,
  explanation: string,
): Factor {
  return {
    key,
    label: FACTOR_LABELS[key],
    available: false,
    baseWeight: BASE_WEIGHTS[key] / 100,
    weight: 0,
    rawValue,
    score: null,
    contribution: 0,
    explanation,
  };
}

function availableFactor(
  key: FactorKey,
  rawValue: number,
  score: number,
  explanation: string,
): Factor {
  return {
    key,
    label: FACTOR_LABELS[key],
    available: true,
    baseWeight: BASE_WEIGHTS[key] / 100,
    weight: 0,
    rawValue: round(rawValue, 4),
    score: round(clamp(score, 0, 100), 2),
    contribution: 0,
    explanation,
  };
}

function momentumFactor(coin: Coin): Factor {
  const parts: { value: number; weight: number; label: string }[] = [];
  if (coin.change24h !== null) parts.push({ value: coin.change24h, weight: 0.2, label: '24h' });
  if (coin.change7d !== null) parts.push({ value: coin.change7d, weight: 0.4, label: '7d' });
  if (coin.change30d !== null) parts.push({ value: coin.change30d, weight: 0.4, label: '30d' });

  if (parts.length === 0) {
    return unavailableFactor(
      'momentum',
      null,
      'No 24h, 7d or 30d price change was available. The factor is excluded and the remaining weights are re-normalised — it is never treated as zero.',
    );
  }

  const weightSum = parts.reduce((sum, part) => sum + part.weight, 0);
  const blended = parts.reduce((sum, part) => sum + part.value * part.weight, 0) / weightSum;
  const score = logistic(blended, 0, 12);
  const used = parts.map((part) => part.label).join(' + ');
  const reweighted = weightSum < 1 ? ' (re-normalised over the available horizons)' : '';

  return availableFactor(
    'momentum',
    blended,
    score,
    `Weighted ${used} price change of ${round(blended, 2)}%${reweighted}, mapped through a logistic curve centred on 0% with a scale of ±12 points.`,
  );
}

function relativeVolumeFactor(coin: Coin, stats: UniverseStats): Factor {
  const turnover = turnoverOf(coin);
  if (turnover === null) {
    return unavailableFactor(
      'relativeVolume',
      null,
      '24h volume or market cap is missing, so turnover cannot be computed for this coin.',
    );
  }
  const percentile = percentileRank(stats.turnoverSorted, turnover);
  let score = percentile;
  let note = '';
  if (coin.volume24h !== null && coin.volume24h < THIN_VOLUME_USD) {
    score = Math.min(score, 20);
    note = ' Score capped at 20 because 24h dollar volume is below $100,000, where turnover readings are unreliable.';
  }
  return availableFactor(
    'relativeVolume',
    turnover * 100,
    score,
    `24h turnover (volume ÷ market cap) of ${round(turnover * 100, 3)}% ranks at the ${round(percentile, 1)}th percentile of the ${stats.size} screened coins.${note}`,
  );
}

function trendFactor(coin: Coin): Factor {
  const prices = coin.sparkline7d;
  if (!prices || prices.length < 24) {
    return unavailableFactor(
      'trend',
      null,
      'Fewer than 24 hourly price points were available, which is not enough to measure the 7-day trend.',
    );
  }
  const last = prices[prices.length - 1];
  const baseline = mean(prices.slice(-72));
  if (baseline === null || baseline <= 0) {
    return unavailableFactor('trend', null, 'Hourly price history could not be averaged.');
  }

  const aboveBaseline = ((last - baseline) / baseline) * 100;
  const slopePerHour = logSlopePercentPerStep(prices);
  if (slopePerHour === null) {
    return unavailableFactor(
      'trend',
      null,
      'The 7-day regression slope could not be computed from the available hourly prices.',
    );
  }
  const slopePerDay = slopePerHour * 24;

  let min = Infinity;
  let max = -Infinity;
  for (const price of prices) {
    if (price < min) min = price;
    if (price > max) max = price;
  }
  const rangePosition = max > min ? ((last - min) / (max - min)) * 100 : 50;

  const score =
    0.45 * logistic(aboveBaseline, 0, 6) +
    0.4 * logistic(slopePerDay, 0, 2.5) +
    0.15 * rangePosition;

  return availableFactor(
    'trend',
    slopePerDay,
    score,
    `Price is ${round(aboveBaseline, 2)}% versus its ${Math.min(72, prices.length)}-hour mean, the 7-day log-regression slope is ${round(slopePerDay, 2)}% per day, and price sits at ${round(rangePosition, 0)}% of the 7-day range.`,
  );
}

function relativeStrengthFactor(coin: Coin, btc: Coin | null): Factor {
  if (btc === null) {
    return unavailableFactor(
      'relativeStrength',
      null,
      'Bitcoin is not present in the screened universe, so there is no benchmark to measure relative strength against.',
    );
  }
  if (coin.id === btc.id) {
    return availableFactor(
      'relativeStrength',
      0,
      50,
      'This coin is the benchmark itself: relative strength versus BTC is by definition neutral (50/100).',
    );
  }

  const horizon =
    coin.change7d !== null && btc.change7d !== null
      ? '7d'
      : coin.change30d !== null && btc.change30d !== null
        ? '30d'
        : null;
  if (horizon === null) {
    return unavailableFactor(
      'relativeStrength',
      null,
      'The coin and Bitcoin do not share an available 7d or 30d return horizon, so relative strength cannot be compared without mixing time periods.',
    );
  }

  const coinChange = horizon === '7d' ? coin.change7d : coin.change30d;
  const btcChange = horizon === '7d' ? btc.change7d : btc.change30d;
  if (coinChange === null || btcChange === null) {
    return unavailableFactor('relativeStrength', null, 'A matched return horizon is unavailable.');
  }
  const spread = coinChange - btcChange;
  return availableFactor(
    'relativeStrength',
    spread,
    logistic(spread, 0, 8),
    `Outperforms BTC by ${round(spread, 2)} percentage points over ${horizon} (coin ${round(coinChange, 2)}% vs BTC ${round(btcChange, 2)}%), mapped with a logistic curve scaled at ±8 points.`,
  );
}

function liquidityFactor(coin: Coin, stats: UniverseStats): Factor {
  const volume = coin.volume24h;
  if (volume === null || !Number.isFinite(volume) || volume <= 0) {
    return unavailableFactor(
      'liquidity',
      null,
      'No usable 24h dollar volume was reported, so liquidity cannot be scored.',
    );
  }
  const volumePercentile = percentileRank(stats.logVolumeSorted, Math.log10(volume));
  const rank = coin.marketCapRank;
  const rankScore =
    rank !== null && rank > 0 ? clamp(100 - ((rank - 1) / 249) * 100, 0, 100) : null;
  const score =
    rankScore === null ? volumePercentile : 0.7 * volumePercentile + 0.3 * rankScore;

  const rankNote =
    rankScore === null
      ? ' Market-cap rank was unavailable, so the score uses dollar-volume percentile only.'
      : ` It also blends 30% market-cap rank (rank ${rank}).`;

  return availableFactor(
    'liquidity',
    volume,
    score,
    `24h dollar volume of $${Math.round(volume).toLocaleString('en-US')} sits at the ${round(volumePercentile, 1)}th percentile of the universe.${rankNote}`,
  );
}

function volatilityFactor(coin: Coin): Factor {
  const prices = coin.sparkline7d;
  if (!prices || prices.length < 24) {
    return unavailableFactor(
      'volatility',
      null,
      'Not enough hourly price points were available to measure realised volatility.',
    );
  }
  const returns: number[] = [];
  for (let i = 1; i < prices.length; i += 1) {
    if (prices[i - 1] > 0 && prices[i] > 0) returns.push(Math.log(prices[i] / prices[i - 1]));
  }
  const deviation = standardDeviation(returns);
  if (deviation === null) {
    return unavailableFactor('volatility', null, 'Hourly returns were insufficient to size risk.');
  }
  const annualized = deviation * Math.sqrt(24 * 365) * 100;
  const score = 100 - clamp((annualized - 40) / 120, 0, 1) * 100;

  return availableFactor(
    'volatility',
    annualized,
    score,
    `Realised from hourly closes over 7 days: ${round(annualized, 1)}% annualised. A score of 100 means ≤40% annualised, falling linearly to 0 at ≥160%.`,
  );
}

/** Computes the six raw factor scores for one coin (weights still at defaults). */
export function computeFactors(
  coin: Coin,
  btc: Coin | null,
  stats: UniverseStats,
): Factor[] {
  return [
    momentumFactor(coin),
    relativeVolumeFactor(coin, stats),
    trendFactor(coin),
    relativeStrengthFactor(coin, btc),
    liquidityFactor(coin, stats),
    volatilityFactor(coin),
  ];
}

/**
 * Applies a weight set to already-computed factors, re-normalising over the
 * factors that actually have a value and leaving unavailable ones at zero weight
 * (never zero score).
 */
export function applyWeights(factors: Factor[], weights: Weights): Factor[] {
  const total = FACTOR_KEYS.reduce((sum, key) => {
    const value = toNumberOrNull(weights[key]);
    return sum + (value !== null && value > 0 ? value : 0);
  }, 0);

  const baseWeights = new Map<FactorKey, number>();
  for (const key of FACTOR_KEYS) {
    const value = toNumberOrNull(weights[key]);
    baseWeights.set(key, total > 0 && value !== null && value > 0 ? value / total : 0);
  }

  const availableBaseSum = factors.reduce((sum, factor) => {
    if (!factor.available || factor.score === null) return sum;
    return sum + (baseWeights.get(factor.key) ?? 0);
  }, 0);

  return factors.map((factor) => {
    const baseWeight = baseWeights.get(factor.key) ?? 0;
    const usable = factor.available && factor.score !== null && availableBaseSum > 0;
    const weight = usable ? baseWeight / availableBaseSum : 0;
    return {
      ...factor,
      baseWeight: round(baseWeight, 6),
      weight: round(weight, 6),
      contribution: usable ? round((factor.score as number) * weight, 4) : 0,
    };
  });
}

/** Sum of contributions, i.e. the weighted score on a 0–100 scale. */
export function weightedScore(factors: Factor[]): number | null {
  const usable = factors.filter((factor) => factor.available && factor.score !== null);
  if (usable.length === 0) return null;
  return round(
    usable.reduce((sum, factor) => sum + factor.contribution, 0),
    2,
  );
}

/** Share of the configured weight that could actually be evaluated (0–1). */
export function coverageOf(factors: Factor[]): number {
  return round(
    factors.reduce(
      (sum, factor) => sum + (factor.available && factor.score !== null ? factor.baseWeight : 0),
      0,
    ),
    4,
  );
}

export function qualityFromCoverage(coverage: number): DataQuality {
  if (coverage >= 0.85) return 'good';
  if (coverage >= MIN_COVERAGE) return 'fair';
  return 'insufficient';
}

export function confidenceOf(params: {
  coverage: number;
  score: number | null;
  lastUpdated: string | null;
  now?: number;
}): number {
  const now = params.now ?? Date.now();
  let recencyScore = 30;
  if (params.lastUpdated) {
    const timestamp = new Date(params.lastUpdated).getTime();
    if (!Number.isNaN(timestamp)) {
      const ageMinutes = Math.max(0, (now - timestamp) / 60_000);
      recencyScore = clamp(100 - ageMinutes * 5, 0, 100);
    }
  }
  const value =
    0.5 * params.coverage * 100 + 0.3 * recencyScore + 0.2 * (params.score ?? 0);
  return round(clamp(value, 0, 100), 1);
}

function unavailableFieldWarning(
  label: string,
  field: string,
  state?: MarketValueState,
): string {
  if (state === 'missing') return `${label} was omitted by the provider.`;
  if (state === 'null') return `${label} was explicitly reported as null by the provider.`;
  if (state === 'zero') return `${label} was reported as zero and is unusable for this calculation.`;
  if (state === 'invalid') return `${label} had an invalid value in the provider response.`;
  return `${label} is unavailable from the provider (field: ${field}).`;
}

export function warningsFor(coin: Coin, factors: Factor[], coverage: number, now: number): string[] {
  const warnings: string[] = [];

  if (coin.price === null) {
    warnings.push(unavailableFieldWarning('Price', 'current_price', coin.dataStates?.current_price));
  }
  if (coin.marketCap === null) {
    warnings.push(unavailableFieldWarning('Market cap', 'market_cap', coin.dataStates?.market_cap));
  }
  if (coin.volume24h === null) {
    warnings.push(unavailableFieldWarning('24h volume', 'total_volume', coin.dataStates?.total_volume));
  }
  if (coin.ath === null) {
    warnings.push(unavailableFieldWarning('All-time high', 'ath', coin.dataStates?.ath));
  }

  if (coverage === 0) {
    warnings.push(
      'No factor could be evaluated for this coin, so no score is shown rather than a default of zero.',
    );
  } else if (coverage < MIN_COVERAGE) {
    const evaluated = factors.filter((factor) => factor.available).length;
    warnings.push(
      `Limited data coverage (${Math.round(coverage * 100)}%): the score uses ${evaluated} of 6 factors and is excluded from strategy picks.`,
    );
  }

  if (coin.lastUpdated) {
    const timestamp = new Date(coin.lastUpdated).getTime();
    if (!Number.isNaN(timestamp) && now - timestamp > STALE_MINUTES * 60_000) {
      warnings.push(`Provider data is more than ${STALE_MINUTES} minutes old.`);
    }
  }

  const volatility = factors.find((factor) => factor.key === 'volatility');
  if (volatility?.available && volatility.rawValue !== null && volatility.rawValue > 120) {
    warnings.push('Very high volatility (over 120% annualised).');
  }

  if (coin.volume24h !== null && coin.volume24h > 0 && coin.volume24h < MIN_DEPTH_VOLUME_USD) {
    warnings.push('Thin liquidity: less than $250,000 traded in 24h.');
  }

  if (coin.athChangePercentage !== null && coin.athChangePercentage < -90) {
    warnings.push('Trades more than 90% below its all-time high.');
  }

  return warnings;
}

/** Full scored record for a single coin. */
export function scoreCoin(
  coin: Coin,
  btc: Coin | null,
  stats: UniverseStats,
  options: { now?: number; weights?: Weights } = {},
): ScoredCoin {
  const now = options.now ?? Date.now();
  const rawFactors = computeFactors(coin, btc, stats);
  const factors = applyWeights(rawFactors, options.weights ?? BASE_WEIGHTS);
  const score = weightedScore(factors);
  const coverage = coverageOf(factors);

  return {
    coin,
    score,
    confidence: confidenceOf({
      coverage,
      score,
      lastUpdated: coin.lastUpdated,
      now,
    }),
    coverage,
    factors,
    warnings: warningsFor(coin, factors, coverage, now),
    dataQuality: qualityFromCoverage(coverage),
    methodologyVersion: METHODOLOGY_VERSION,
    calculatedAt: new Date(now).toISOString(),
  };
}

export function findBenchmark(coins: Coin[]): Coin | null {
  return (
    coins.find((coin) => coin.id === 'bitcoin') ??
    coins.find((coin) => coin.symbol.toLowerCase() === 'btc') ??
    null
  );
}

/** Scores the whole universe and returns it ordered best-score first. */
export function scoreUniverse(
  coins: Coin[],
  options: { now?: number; weights?: Weights } = {},
): ScoredCoin[] {
  const btc = findBenchmark(coins);
  const stats = buildUniverseStats(coins);
  const scored = coins.map((coin) => scoreCoin(coin, btc, stats, options));

  return scored.sort((a, b) => {
    const scoreA = a.score ?? -1;
    const scoreB = b.score ?? -1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    const capA = a.coin.marketCap ?? -1;
    const capB = b.coin.marketCap ?? -1;
    if (capB !== capA) return capB - capA;
    return a.coin.id.localeCompare(b.coin.id);
  });
}
