import {
  DEFAULT_WEIGHTS,
  strategyDefinitionSchema,
  type StrategyDefinition,
  type StrategyId,
  type Weights,
} from '@/lib/types';
import { clamp } from '@/lib/utils';

export const STRATEGY_IDS: StrategyId[] = [
  'balanced',
  'momentum',
  'trend_rs',
  'high_score_liquidity',
  'custom',
];

export const BUILT_IN_STRATEGIES: Record<Exclude<StrategyId, 'custom'>, StrategyDefinition> = {
  balanced: {
    id: 'balanced',
    name: 'Balanced Multi-Factor',
    version: '1.0.0',
    description:
      'Default strategy. Uses the methodology weights unchanged: momentum 25, relative volume 20, trend 20, relative strength 20, liquidity 10, volatility 5.',
    weights: { ...DEFAULT_WEIGHTS },
    selectCount: 15,
    minScore: 0,
    minVolumeUsd: 1_000_000,
  },
  momentum: {
    id: 'momentum',
    name: 'Momentum Focus',
    version: '1.0.0',
    description:
      'Reweights the same verified factor scores towards recent price momentum (45%) with relative volume (25%) as confirmation, and drops the volatility term so the ranking is not dampened.',
    weights: {
      momentum: 45,
      relativeVolume: 25,
      trend: 15,
      relativeStrength: 10,
      liquidity: 5,
      volatility: 0,
    },
    selectCount: 15,
    minScore: 0,
    minVolumeUsd: 1_000_000,
  },
  trend_rs: {
    id: 'trend_rs',
    name: 'Trend + Relative Strength',
    version: '1.0.0',
    description:
      'Reweights towards structural trend (35%) and outperformance versus Bitcoin (35%), which suits multi-week swing horizons.',
    weights: {
      momentum: 10,
      relativeVolume: 10,
      trend: 35,
      relativeStrength: 35,
      liquidity: 5,
      volatility: 5,
    },
    selectCount: 15,
    minScore: 0,
    minVolumeUsd: 1_000_000,
  },
  high_score_liquidity: {
    id: 'high_score_liquidity',
    name: 'High Score + Liquidity',
    version: '1.0.0',
    description:
      'Reweights towards liquidity (30%) and requires at least $5,000,000 of 24h volume, so picks are restricted to coins that can be traded in size.',
    weights: {
      momentum: 20,
      relativeVolume: 15,
      trend: 15,
      relativeStrength: 15,
      liquidity: 30,
      volatility: 5,
    },
    selectCount: 15,
    minScore: 0,
    minVolumeUsd: 5_000_000,
  },
};

export function isStrategyId(value: unknown): value is StrategyId {
  return typeof value === 'string' && (STRATEGY_IDS as string[]).includes(value);
}

export function normalizeStrategyId(value: unknown, fallback: StrategyId = 'balanced'): StrategyId {
  return isStrategyId(value) ? value : fallback;
}

export interface StrategyOverrides {
  selectCount?: number | null;
  minScore?: number | null;
  minVolumeUsd?: number | null;
  customWeights?: Partial<Weights> | null;
}

function mergeWeights(base: Weights, override?: Partial<Weights> | null): Weights {
  if (!override) return { ...base };
  return {
    momentum: clamp(Number(override.momentum ?? base.momentum), 0, 100),
    relativeVolume: clamp(Number(override.relativeVolume ?? base.relativeVolume), 0, 100),
    trend: clamp(Number(override.trend ?? base.trend), 0, 100),
    relativeStrength: clamp(Number(override.relativeStrength ?? base.relativeStrength), 0, 100),
    liquidity: clamp(Number(override.liquidity ?? base.liquidity), 0, 100),
    volatility: clamp(Number(override.volatility ?? base.volatility), 0, 100),
  };
}

/**
 * Resolves a strategy id (plus optional user overrides) into a complete, versioned
 * strategy definition. Invalid input never throws — it falls back to the default.
 */
export function resolveStrategy(
  id: unknown,
  overrides: StrategyOverrides = {},
): StrategyDefinition {
  const strategyId = normalizeStrategyId(id);
  const base =
    strategyId === 'custom'
      ? {
          id: 'custom' as StrategyId,
          name: 'Custom Weights',
          version: '1.0.0',
          description:
            'User-defined weights. Only the six verified factor scores are reweighted — no extra data is introduced.',
          weights: mergeWeights(DEFAULT_WEIGHTS, overrides.customWeights),
          selectCount: 15,
          minScore: 0,
          minVolumeUsd: 0,
        }
      : {
          ...BUILT_IN_STRATEGIES[strategyId],
          weights: mergeWeights(
            BUILT_IN_STRATEGIES[strategyId].weights,
            strategyId === 'balanced' ? overrides.customWeights : null,
          ),
        };

  const candidate: StrategyDefinition = {
    ...base,
    selectCount: clamp(
      Math.round(Number(overrides.selectCount ?? base.selectCount)),
      10,
      20,
    ),
    minScore: clamp(Number(overrides.minScore ?? base.minScore), 0, 100),
    minVolumeUsd: Math.max(0, Number(overrides.minVolumeUsd ?? base.minVolumeUsd)),
  };

  const parsed = strategyDefinitionSchema.safeParse(candidate);
  if (!parsed.success) {
    const fallback = BUILT_IN_STRATEGIES.balanced;
    return { ...fallback, weights: { ...fallback.weights } };
  }
  return parsed.data;
}

export function listStrategies(): StrategyDefinition[] {
  return [
    ...STRATEGY_IDS.filter((id): id is Exclude<StrategyId, 'custom'> => id !== 'custom').map(
      (id) => resolveStrategy(id),
    ),
    resolveStrategy('custom'),
  ];
}
