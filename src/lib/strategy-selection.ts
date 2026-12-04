import {
  applyWeights,
  coverageOf,
  findBenchmark,
  MIN_COVERAGE,
  turnoverOf,
  weightedScore,
} from '@/lib/scoring';
import type {
  Coin,
  Factor,
  KeyFactor,
  ScoredCoin,
  StrategyDefinition,
  StrategyPick,
} from '@/lib/types';
import { clamp, round } from '@/lib/utils';

export interface StrategyEvaluation {
  coin: ScoredCoin;
  factors: Factor[];
  strategyScore: number;
  strategyCoverage: number;
}

function pct(value: number, digits = 2): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${round(value, digits).toFixed(digits)}%`;
}

function usd(value: number): string {
  if (value >= 1_000_000_000) return `$${round(value / 1_000_000_000, 2)}B`;
  if (value >= 1_000_000) return `$${round(value / 1_000_000, 2)}M`;
  if (value >= 1_000) return `$${round(value / 1_000, 2)}K`;
  return `$${round(value, 2)}`;
}

/** Re-weights an already-scored coin with a strategy's weights. */
export function evaluateForStrategy(
  scored: ScoredCoin,
  strategy: StrategyDefinition,
): StrategyEvaluation | null {
  const factors = applyWeights(scored.factors, strategy.weights);
  const strategyScore = weightedScore(factors);
  const strategyCoverage = coverageOf(factors);
  if (strategyScore === null) return null;
  if (strategyCoverage < MIN_COVERAGE) return null;
  return { coin: scored, factors, strategyScore, strategyCoverage };
}

/**
 * Applies the strategy filters and returns a fully deterministic ordering:
 * strategy score desc → methodology score desc → market cap desc → id asc.
 */
export function rankUniverse(
  scored: ScoredCoin[],
  strategy: StrategyDefinition,
): StrategyEvaluation[] {
  const evaluations: StrategyEvaluation[] = [];

  for (const scoredCoin of scored) {
    if (scoredCoin.dataQuality === 'insufficient') continue;
    const evaluation = evaluateForStrategy(scoredCoin, strategy);
    if (!evaluation) continue;
    if (evaluation.strategyScore < strategy.minScore) continue;
    if (strategy.minVolumeUsd > 0) {
      const volume = scoredCoin.coin.volume24h;
      if (volume === null || volume < strategy.minVolumeUsd) continue;
    }
    evaluations.push(evaluation);
  }

  evaluations.sort((a, b) => {
    if (b.strategyScore !== a.strategyScore) return b.strategyScore - a.strategyScore;
    const baseA = a.coin.score ?? -1;
    const baseB = b.coin.score ?? -1;
    if (baseB !== baseA) return baseB - baseA;
    const capA = a.coin.coin.marketCap ?? -1;
    const capB = b.coin.coin.marketCap ?? -1;
    if (capB !== capA) return capB - capA;
    return a.coin.coin.id.localeCompare(b.coin.coin.id);
  });

  return evaluations;
}

function topKeyFactors(factors: Factor[], limit = 3): KeyFactor[] {
  return [...factors]
    .filter((factor) => factor.available && factor.score !== null)
    .sort((a, b) => {
      if (b.contribution !== a.contribution) return b.contribution - a.contribution;
      return a.key.localeCompare(b.key);
    })
    .slice(0, limit)
    .map((factor) => ({
      label: factor.label,
      score: round(factor.score as number, 1),
      weight: round(factor.weight * 100, 1),
      detail: factor.explanation,
    }));
}

function buildSelectionReason(params: {
  rank: number;
  total: number;
  strategy: StrategyDefinition;
  evaluation: StrategyEvaluation;
  btc: Coin | null;
}): string {
  const { rank, total, strategy, evaluation, btc } = params;
  const coin = evaluation.coin.coin;
  const parts: string[] = [];

  parts.push(
    `Ranked #${rank} of ${total} screened coins on ${strategy.name} v${strategy.version} with a strategy score of ${round(evaluation.strategyScore, 1)}/100.`,
  );

  const contributors = [...evaluation.factors]
    .filter((factor) => factor.available && factor.score !== null)
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, 2);

  if (contributors.length > 0) {
    const text = contributors
      .map(
        (factor) =>
          `${factor.label} ${round(factor.score as number, 1)}/100 (effective weight ${Math.round(factor.weight * 100)}%)`,
      )
      .join(' and ');
    parts.push(`Largest weighted contributions came from ${text}.`);
  }

  if (coin.change7d !== null) {
    if (btc && btc.id !== coin.id && btc.change7d !== null) {
      parts.push(
        `Over 7 days it moved ${pct(coin.change7d)} versus BTC ${pct(btc.change7d)} (relative strength ${pct(coin.change7d - btc.change7d)}).`,
      );
    } else {
      const thirty =
        coin.change30d !== null ? ` and ${pct(coin.change30d)} over 30 days` : '';
      parts.push(`Over 7 days it moved ${pct(coin.change7d)}${thirty}.`);
    }
  }

  const turnover = turnoverOf(coin);
  if (turnover !== null && coin.volume24h !== null) {
    parts.push(
      `24h turnover is ${round(turnover * 100, 2)}% of market cap on ${usd(coin.volume24h)} of volume.`,
    );
  }

  return parts.join(' ');
}

function buildRiskNotes(params: {
  evaluation: StrategyEvaluation;
  confidenceScore: number;
}): string[] {
  const { evaluation, confidenceScore } = params;
  const coin = evaluation.coin.coin;
  const notes: string[] = [];

  const volatility = evaluation.factors.find((factor) => factor.key === 'volatility');
  if (volatility?.available && volatility.rawValue !== null) {
    notes.push(
      `Realised volatility is ${round(volatility.rawValue, 1)}% annualised over the last 7 days, so a swing position can move well outside its expected range within days.`,
    );
  } else {
    notes.push(
      'Realised volatility could not be measured from the available history, which is itself a risk factor for a multi-week horizon.',
    );
  }

  if (coin.volume24h !== null) {
    if (coin.volume24h < 1_000_000) {
      notes.push(
        `24h dollar volume is only ${usd(coin.volume24h)}, which limits the size the book can absorb without slippage.`,
      );
    } else {
      notes.push(
        `Liquidity of ${usd(coin.volume24h)} over 24h supports normal sizing but can thin out quickly during market stress.`,
      );
    }
  } else {
    notes.push('24h dollar volume is unavailable, so slippage cannot be estimated for this coin.');
  }

  if (coin.athChangePercentage !== null) {
    notes.push(
      `The coin trades ${round(coin.athChangePercentage, 1)}% below its all-time high — a reminder of how deep its drawdowns have been.`,
    );
  }

  if (coin.maxSupply === null && coin.totalSupply !== null) {
    notes.push('No maximum supply is defined, so future emissions can dilute the price.');
  }

  if (confidenceScore < 70) {
    notes.push(
      `Confidence is ${round(confidenceScore, 1)}/100; part of the ranking rests on incomplete data rather than a full six-factor read.`,
    );
  }

  for (const warning of evaluation.coin.warnings.slice(0, 2)) {
    notes.push(warning);
  }

  notes.push(
    'The score is a descriptive statistic of past price and volume, not a forecast; no stop-loss, target or position size is implied and this is not investment advice.',
  );

  return Array.from(new Set(notes));
}

export interface SelectPicksOptions {
  count?: number;
  btc?: Coin | null;
}

/** Deterministic strategy selection: ranked, explained, risk-annotated. */
export function selectPicks(
  scored: ScoredCoin[],
  strategy: StrategyDefinition,
  options: SelectPicksOptions = {},
): StrategyPick[] {
  const count = clamp(Math.round(options.count ?? strategy.selectCount), 10, 20);
  const btc = options.btc ?? findBenchmark(scored.map((entry) => entry.coin));
  const ranked = rankUniverse(scored, strategy);
  const total = scored.length;
  const picks: StrategyPick[] = [];

  for (let index = 0; index < Math.min(count, ranked.length); index += 1) {
    const evaluation = ranked[index];
    const rank = index + 1;
    const coin = evaluation.coin.coin;
    const confidenceScore = round(
      clamp(0.6 * evaluation.coin.confidence + 0.4 * evaluation.strategyCoverage * 100, 0, 100),
      1,
    );

    picks.push({
      rank,
      coinId: coin.id,
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      image: coin.image,
      price: coin.price,
      change24h: coin.change24h,
      change7d: coin.change7d,
      volume24h: coin.volume24h,
      marketCap: coin.marketCap,
      baseScore: evaluation.coin.score,
      strategyScore: round(evaluation.strategyScore, 2),
      confidenceScore,
      selectionReason: buildSelectionReason({ rank, total, strategy, evaluation, btc }),
      keyFactors: topKeyFactors(evaluation.factors),
      riskNotes: buildRiskNotes({ evaluation, confidenceScore }),
      scored: evaluation.coin,
    });
  }

  return picks;
}
