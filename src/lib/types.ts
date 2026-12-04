import { z } from 'zod';

/* -------------------------------------------------------------------------- */
/* Shared primitives                                                           */
/* -------------------------------------------------------------------------- */

export const providerSchema = z.enum(['coingecko', 'coincap']);
export type Provider = z.infer<typeof providerSchema>;

export const cacheMetaSchema = z.object({
  hit: z.boolean(),
  stale: z.boolean(),
  ageSeconds: z.number(),
  ttlSeconds: z.number(),
  fetchedAt: z.string(),
  source: z.string(),
});
export type CacheMeta = z.infer<typeof cacheMetaSchema>;

export const apiMetaSchema = z.object({
  cache: cacheMetaSchema,
  generatedAt: z.string(),
  provider: z.string(),
  warnings: z.array(z.string()),
});
export type ApiMeta = z.infer<typeof apiMetaSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    message: z.string(),
    code: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/* -------------------------------------------------------------------------- */
/* Market data                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Normalised market row. Every numeric field is `null` when the upstream
 * provider did not return it — a missing value is never coerced to zero.
 */
export const marketValueStateSchema = z.enum([
  'missing',
  'null',
  'zero',
  'invalid',
  'available',
]);
export type MarketValueState = z.infer<typeof marketValueStateSchema>;

export const coinSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  price: z.number().nullable(),
  marketCap: z.number().nullable(),
  marketCapRank: z.number().nullable(),
  fullyDilutedValuation: z.number().nullable(),
  volume24h: z.number().nullable(),
  high24h: z.number().nullable(),
  low24h: z.number().nullable(),
  priceChange24h: z.number().nullable(),
  change1h: z.number().nullable(),
  change24h: z.number().nullable(),
  change7d: z.number().nullable(),
  change30d: z.number().nullable(),
  circulatingSupply: z.number().nullable(),
  totalSupply: z.number().nullable(),
  maxSupply: z.number().nullable(),
  ath: z.number().nullable(),
  athChangePercentage: z.number().nullable(),
  atl: z.number().nullable(),
  atlChangePercentage: z.number().nullable(),
  lastUpdated: z.string().nullable(),
  /** Hourly closes for the last 7 days (CoinGecko sparkline, up to 168 points). */
  sparkline7d: z.array(z.number()).nullable(),
  /** Raw provider state, so omitted, null, zero, invalid and usable values stay distinct. */
  dataStates: z.record(marketValueStateSchema).optional(),
  provider: providerSchema,
});
export type Coin = z.infer<typeof coinSchema>;

/* -------------------------------------------------------------------------- */
/* Scoring                                                                     */
/* -------------------------------------------------------------------------- */

export const factorKeySchema = z.enum([
  'momentum',
  'relativeVolume',
  'trend',
  'relativeStrength',
  'liquidity',
  'volatility',
]);
export type FactorKey = z.infer<typeof factorKeySchema>;

export const factorSchema = z.object({
  key: factorKeySchema,
  label: z.string(),
  available: z.boolean(),
  /** Configured weight before re-normalisation (0–1). */
  baseWeight: z.number(),
  /** Effective weight after re-normalisation over available factors (0–1). */
  weight: z.number(),
  rawValue: z.number().nullable(),
  score: z.number().nullable(),
  contribution: z.number(),
  explanation: z.string(),
});
export type Factor = z.infer<typeof factorSchema>;

export const dataQualitySchema = z.enum(['good', 'fair', 'insufficient']);
export type DataQuality = z.infer<typeof dataQualitySchema>;

export const scoredCoinSchema = z.object({
  coin: coinSchema,
  score: z.number().nullable(),
  confidence: z.number(),
  coverage: z.number(),
  factors: z.array(factorSchema),
  warnings: z.array(z.string()),
  dataQuality: dataQualitySchema,
  methodologyVersion: z.string(),
  calculatedAt: z.string(),
});
export type ScoredCoin = z.infer<typeof scoredCoinSchema>;

export const weightsSchema = z.object({
  momentum: z.number().min(0).max(100),
  relativeVolume: z.number().min(0).max(100),
  trend: z.number().min(0).max(100),
  relativeStrength: z.number().min(0).max(100),
  liquidity: z.number().min(0).max(100),
  volatility: z.number().min(0).max(100),
});
export type Weights = z.infer<typeof weightsSchema>;

/* -------------------------------------------------------------------------- */
/* Strategy engine                                                             */
/* -------------------------------------------------------------------------- */

export const strategyIdSchema = z.enum([
  'balanced',
  'momentum',
  'trend_rs',
  'high_score_liquidity',
  'custom',
]);
export type StrategyId = z.infer<typeof strategyIdSchema>;

export const strategyDefinitionSchema = z.object({
  id: strategyIdSchema,
  name: z.string(),
  version: z.string(),
  description: z.string(),
  weights: weightsSchema,
  selectCount: z.number().int().min(10).max(20),
  minScore: z.number().min(0).max(100),
  minVolumeUsd: z.number().min(0),
});
export type StrategyDefinition = z.infer<typeof strategyDefinitionSchema>;

export const keyFactorSchema = z.object({
  label: z.string(),
  score: z.number(),
  weight: z.number(),
  detail: z.string(),
});
export type KeyFactor = z.infer<typeof keyFactorSchema>;

export const strategyPickSchema = z.object({
  rank: z.number().int().min(1),
  coinId: z.string(),
  symbol: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  price: z.number().nullable(),
  change24h: z.number().nullable(),
  change7d: z.number().nullable(),
  volume24h: z.number().nullable(),
  marketCap: z.number().nullable(),
  baseScore: z.number().nullable(),
  strategyScore: z.number(),
  confidenceScore: z.number(),
  selectionReason: z.string(),
  keyFactors: z.array(keyFactorSchema),
  riskNotes: z.array(z.string()),
  scored: scoredCoinSchema,
});
export type StrategyPick = z.infer<typeof strategyPickSchema>;

/* -------------------------------------------------------------------------- */
/* History and indicators                                                      */
/* -------------------------------------------------------------------------- */

export const historyPointSchema = z.object({
  t: z.number(),
  price: z.number(),
  marketCap: z.number().nullable(),
  volume: z.number().nullable(),
});
export type HistoryPoint = z.infer<typeof historyPointSchema>;

export const trendLabelSchema = z.enum(['bullish', 'neutral', 'bearish', 'unknown']);
export type TrendLabel = z.infer<typeof trendLabelSchema>;

export const indicatorsSchema = z.object({
  sma20: z.number().nullable(),
  sma50: z.number().nullable(),
  ema12: z.number().nullable(),
  ema26: z.number().nullable(),
  rsi14: z.number().nullable(),
  macd: z.number().nullable(),
  macdSignal: z.number().nullable(),
  macdHistogram: z.number().nullable(),
  bollingerUpper: z.number().nullable(),
  bollingerMiddle: z.number().nullable(),
  bollingerLower: z.number().nullable(),
  atr14Percent: z.number().nullable(),
  annualizedVolatility: z.number().nullable(),
  maxDrawdown: z.number().nullable(),
  priceVsSma50: z.number().nullable(),
  trendLabel: trendLabelSchema,
});
export type Indicators = z.infer<typeof indicatorsSchema>;

/* -------------------------------------------------------------------------- */
/* Whale trades                                                                */
/* -------------------------------------------------------------------------- */

export const whaleTradeSchema = z.object({
  id: z.string(),
  coinId: z.string().nullable(),
  baseSymbol: z.string(),
  pair: z.string(),
  exchange: z.string(),
  side: z.enum(['buy', 'sell']),
  price: z.number(),
  quantity: z.number(),
  notional: z.number(),
  timestamp: z.string(),
});
export type WhaleTrade = z.infer<typeof whaleTradeSchema>;

export const whaleSymbolStatusSchema = z.object({
  coinId: z.string().nullable(),
  baseSymbol: z.string(),
  pair: z.string(),
  available: z.boolean(),
  reason: z.string().nullable(),
  tradeCount: z.number().int(),
});

export const whaleTradesResultSchema = z.object({
  available: z.boolean(),
  reason: z.string().nullable(),
  coinId: z.string().nullable(),
  baseSymbol: z.string(),
  pair: z.string(),
  exchange: z.string(),
  thresholdUsd: z.number(),
  thresholdAdjusted: z.boolean(),
  windowSeconds: z.number(),
  updatedAt: z.string(),
  trades: z.array(whaleTradeSchema),
});
export type WhaleTradesResult = z.infer<typeof whaleTradesResultSchema>;

/* -------------------------------------------------------------------------- */
/* Net flow                                                                    */
/* -------------------------------------------------------------------------- */

export const netFlowTimeframeSchema = z.enum(['1h', '4h', '24h', '7d']);
export type NetFlowTimeframe = z.infer<typeof netFlowTimeframeSchema>;

/**
 * Where a flow reading came from: Binance spot taker volume (the keyless
 * default) or CoinGlass futures net flow aggregated over Binance, Bybit and
 * OKX. The two are different measurements and are labelled separately in the UI.
 */
export const netFlowSourceSchema = z.enum(['binance-spot', 'coinglass-futures']);
export type NetFlowSource = z.infer<typeof netFlowSourceSchema>;

export const netFlowPointSchema = z.object({
  t: z.number(),
  net: z.number(),
});

export const netFlowResultSchema = z.object({
  available: z.boolean(),
  reason: z.string().nullable(),
  coinId: z.string().nullable(),
  baseSymbol: z.string(),
  pair: z.string(),
  exchange: z.string(),
  timeframe: netFlowTimeframeSchema,
  source: netFlowSourceSchema,
  inflowUsd: z.number(),
  outflowUsd: z.number(),
  netUsd: z.number(),
  series: z.array(netFlowPointSchema),
  updatedAt: z.string(),
  method: z.string(),
});
export type NetFlowResult = z.infer<typeof netFlowResultSchema>;

/* -------------------------------------------------------------------------- */
/* Liquidation heatmap (estimated from real traded volume)                      */
/* -------------------------------------------------------------------------- */

export const liquidationLevelSchema = z.object({
  price: z.number(),
  intensity: z.number(),
  leverage: z.number(),
  side: z.enum(['long', 'short']),
  distancePercent: z.number(),
});
export type LiquidationLevel = z.infer<typeof liquidationLevelSchema>;

/**
 * `coinglass-model1` is CoinGlass's own liquidation model (requires their
 * Professional plan). `binance-volume-estimate` is this app's clearly labelled
 * estimate derived from real Binance traded volume and leverage assumptions.
 */
export const liquidationModelSchema = z.enum(['coinglass-model1', 'binance-volume-estimate']);
export type LiquidationModel = z.infer<typeof liquidationModelSchema>;

export const liquidationHeatmapSchema = z.object({
  available: z.boolean(),
  reason: z.string().nullable(),
  coinId: z.string().nullable(),
  baseSymbol: z.string(),
  pair: z.string(),
  exchange: z.string(),
  /** Human-readable provider, e.g. `CoinGlass` or `Binance`. */
  provider: z.string(),
  model: liquidationModelSchema,
  /** Explains why this model was used — never hidden from the reader. */
  providerNote: z.string().nullable(),
  currentPrice: z.number().nullable(),
  levels: z.array(liquidationLevelSchema),
  priceBuckets: z.array(z.object({ price: z.number(), volumeUsd: z.number() })),
  method: z.string(),
  disclaimer: z.string(),
  updatedAt: z.string(),
});
export type LiquidationHeatmap = z.infer<typeof liquidationHeatmapSchema>;

/* -------------------------------------------------------------------------- */
/* AI analysis                                                                 */
/* -------------------------------------------------------------------------- */

export const aiAnalysisSchema = z.object({
  coinId: z.string(),
  enabled: z.boolean(),
  source: z.enum(['llm', 'deterministic', 'disabled']),
  model: z.string().nullable(),
  analysis: z.string(),
  generatedAt: z.string(),
  disclaimer: z.string(),
  reason: z.string().nullable(),
});
export type AiAnalysis = z.infer<typeof aiAnalysisSchema>;

/* -------------------------------------------------------------------------- */
/* User preferences and watchlist                                              */
/* -------------------------------------------------------------------------- */

export const DEFAULT_WEIGHTS: Weights = {
  momentum: 25,
  relativeVolume: 20,
  trend: 20,
  relativeStrength: 20,
  liquidity: 10,
  volatility: 5,
};

export const preferencesSchema = z.object({
  strategyId: strategyIdSchema,
  selectCount: z.number().int().min(10).max(20),
  customWeights: weightsSchema,
  aiEnabled: z.boolean(),
  minScore: z.number().min(0).max(100),
  minVolumeUsd: z.number().min(0),
  pageSize: z.union([z.literal(10), z.literal(25), z.literal(50), z.literal(100)]),
  sortKey: z.string(),
  sortOrder: z.enum(['asc', 'desc']),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  strategyId: 'balanced',
  selectCount: 15,
  customWeights: DEFAULT_WEIGHTS,
  aiEnabled: false,
  minScore: 0,
  minVolumeUsd: 0,
  pageSize: 25,
  sortKey: 'score',
  sortOrder: 'desc',
};

export const watchlistEntrySchema = z.object({
  coinId: z.string().min(1),
  symbol: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  addedAt: z.string(),
});
export type WatchlistEntry = z.infer<typeof watchlistEntrySchema>;

export const watchlistPayloadSchema = z.object({
  items: z.array(watchlistEntrySchema),
});
export type WatchlistPayload = z.infer<typeof watchlistPayloadSchema>;

/* -------------------------------------------------------------------------- */
/* API response envelopes                                                      */
/* -------------------------------------------------------------------------- */

export interface CoinsResponse {
  data: {
    coins: ScoredCoin[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    filters: {
      search: string;
      sort: string;
      order: 'asc' | 'desc';
      minScore: number;
      minVolumeUsd: number;
      changeFilter: ChangeFilter;
    };
  };
  meta: ApiMeta;
}

export type ChangeFilter = 'all' | 'gainers' | 'losers' | 'up-7d' | 'down-7d';

export interface CoinDetailResponse {
  data: {
    scored: ScoredCoin;
    history: HistoryPoint[];
    indicators: Indicators;
    historyDays: number;
    pick: StrategyPick | null;
    strategy: { id: StrategyId; name: string; version: string } | null;
    netFlow: NetFlowResult;
    whaleTrades: WhaleTradesResult;
    liquidation: LiquidationHeatmap;
    ai: AiAnalysis | null;
  };
  meta: ApiMeta;
}

export interface StrategyPicksResponse {
  data: {
    picks: StrategyPick[];
    strategy: StrategyDefinition;
    methodologyVersion: string;
    universeSize: number;
    btc: {
      id: string;
      symbol: string;
      change7d: number | null;
      change30d: number | null;
      change24h: number | null;
    } | null;
  };
  meta: ApiMeta;
}

export interface WhaleTradesResponse {
  data: {
    trades: WhaleTrade[];
    symbols: z.infer<typeof whaleSymbolStatusSchema>[];
    updatedAt: string;
  };
  meta: ApiMeta;
}

export interface NetFlowResponse {
  data: {
    timeframe: NetFlowTimeframe;
    items: NetFlowResult[];
    totals: { inflowUsd: number; outflowUsd: number; netUsd: number; availableCount: number };
    updatedAt: string;
  };
  meta: ApiMeta;
}

export interface GlobalResponse {
  data: {
    totalMarketCapUsd: number | null;
    totalVolumeUsd: number | null;
    marketCapChange24h: number | null;
    btcDominance: number | null;
    ethDominance: number | null;
    activeCryptocurrencies: number | null;
    topGainer: { id: string; symbol: string; name: string; change24h: number } | null;
    topLoser: { id: string; symbol: string; name: string; change24h: number } | null;
    coinsTracked: number;
    bullishCount: number;
    bearishCount: number;
    medianScore: number | null;
  };
  meta: ApiMeta;
}

export interface LiquidationHeatmapResponse {
  data: {
    default: LiquidationHeatmap;
    majors: { id: string; symbol: string; name: string }[];
  };
  meta: ApiMeta;
}

export interface HealthResponse {
  status: 'ok';
  version: string;
  timestamp: string;
  uptimeSeconds: number;
  features: {
    googleAuth: boolean;
    devLogin: boolean;
    database: boolean;
    llm: boolean;
    coingeckoKey: boolean;
    binancePublic: boolean;
    coinglass: boolean;
  };
  config: {
    cacheTtlSeconds: number;
    maxStaleSeconds: number;
    methodologyVersion: string;
  };
}

export interface WatchlistResponse {
  data: { items: WatchlistEntry[]; storage: 'database' };
}

export interface PreferencesResponse {
  data: { preferences: Preferences; storage: 'database' };
}

export const coinsDataSchema = z.object({
  coins: z.array(scoredCoinSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totalPages: z.number().int().positive(),
  filters: z.object({
    search: z.string(),
    sort: z.string(),
    order: z.enum(['asc', 'desc']),
    minScore: z.number().min(0),
    minVolumeUsd: z.number().min(0),
    changeFilter: z.enum(['all', 'gainers', 'losers', 'up-7d', 'down-7d']),
  }),
});

export const coinDetailDataSchema = z.object({
  scored: scoredCoinSchema,
  history: z.array(historyPointSchema),
  indicators: indicatorsSchema,
  historyDays: z.number().int().positive(),
  pick: strategyPickSchema.nullable(),
  strategy: z.object({ id: strategyIdSchema, name: z.string(), version: z.string() }).nullable(),
  netFlow: netFlowResultSchema,
  whaleTrades: whaleTradesResultSchema,
  liquidation: liquidationHeatmapSchema,
  ai: aiAnalysisSchema.nullable(),
});

export const strategyPicksDataSchema = z.object({
  picks: z.array(strategyPickSchema),
  strategy: strategyDefinitionSchema,
  methodologyVersion: z.string(),
  universeSize: z.number().int().nonnegative(),
  btc: z.object({
    id: z.string(),
    symbol: z.string(),
    change7d: z.number().nullable(),
    change30d: z.number().nullable(),
    change24h: z.number().nullable(),
  }).nullable(),
});

export const whaleTradesDataSchema = z.object({
  trades: z.array(whaleTradeSchema),
  symbols: z.array(whaleSymbolStatusSchema),
  updatedAt: z.string(),
});

export const netFlowDataSchema = z.object({
  timeframe: netFlowTimeframeSchema,
  items: z.array(netFlowResultSchema),
  totals: z.object({
    inflowUsd: z.number(),
    outflowUsd: z.number(),
    netUsd: z.number(),
    availableCount: z.number().int().nonnegative(),
  }),
  updatedAt: z.string(),
});

export const globalMarketDataSchema = z.object({
  totalMarketCapUsd: z.number().nullable(),
  totalVolumeUsd: z.number().nullable(),
  marketCapChange24h: z.number().nullable(),
  btcDominance: z.number().nullable(),
  ethDominance: z.number().nullable(),
  activeCryptocurrencies: z.number().nullable(),
  topGainer: z.object({ id: z.string(), symbol: z.string(), name: z.string(), change24h: z.number() }).nullable(),
  topLoser: z.object({ id: z.string(), symbol: z.string(), name: z.string(), change24h: z.number() }).nullable(),
  coinsTracked: z.number().int().nonnegative(),
  bullishCount: z.number().int().nonnegative(),
  bearishCount: z.number().int().nonnegative(),
  medianScore: z.number().nullable(),
});

export const liquidationHeatmapDataSchema = z.object({
  default: liquidationHeatmapSchema,
  majors: z.array(z.object({ id: z.string(), symbol: z.string(), name: z.string() })),
});

export const watchlistDataSchema = z.object({
  items: z.array(watchlistEntrySchema),
  storage: z.literal('database'),
});

export const preferencesDataSchema = z.object({
  preferences: preferencesSchema,
  storage: z.literal('database'),
});

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string(),
  timestamp: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  features: z.object({
    googleAuth: z.boolean(),
    devLogin: z.boolean(),
    database: z.boolean(),
    llm: z.boolean(),
    coingeckoKey: z.boolean(),
    binancePublic: z.boolean(),
    coinglass: z.boolean(),
  }),
  config: z.object({
    cacheTtlSeconds: z.number().positive(),
    maxStaleSeconds: z.number().positive(),
    methodologyVersion: z.string(),
  }),
});

export interface SessionUser {
  name: string | null;
  email: string | null;
  image: string | null;
}
