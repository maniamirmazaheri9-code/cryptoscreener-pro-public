/**
 * Server-side configuration.
 *
 * IMPORTANT: this module must only be imported from server code
 * (route handlers, server helpers). It reads non-public environment variables.
 */

export const APP_VERSION = '1.0.0';

function int(value: string | undefined, fallback: number, min = 0): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return parsed;
}

function num(value: string | undefined, fallback: number, min = 0): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return parsed;
}

function str(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  const raw = str(value);
  if (raw === null) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
}

const coingeckoPlan = (() => {
  const plan = str(process.env.COINGECKO_API_PLAN)?.toLowerCase();
  if (plan === 'demo' || plan === 'pro' || plan === 'none') return plan;
  return 'demo';
})();

const aiProviderRaw = (str(process.env.AI_PROVIDER) ?? '').toLowerCase();
const aiProvider: 'openai' | 'anthropic' | null =
  aiProviderRaw === 'openai' || aiProviderRaw === 'anthropic' ? aiProviderRaw : null;

export const env = {
  coingecko: {
    apiKey: str(process.env.COINGECKO_API_KEY),
    plan: coingeckoPlan,
    baseUrl:
      str(process.env.COINGECKO_API_BASE_URL) ??
      (coingeckoPlan === 'pro'
        ? 'https://pro-api.coingecko.com/api/v3'
        : 'https://api.coingecko.com/api/v3'),
    timeoutMs: int(process.env.COINGECKO_TIMEOUT_MS, 10_000, 1_000),
    maxRetries: int(process.env.COINGECKO_MAX_RETRIES, 3, 0),
  },
  fallback: {
    enabled: bool(process.env.ENABLE_FALLBACK_PROVIDER, true),
    baseUrl: str(process.env.COINCAP_API_BASE_URL) ?? 'https://api.coincap.io/v2',
  },
  cache: {
    marketTtlSeconds: int(process.env.MARKET_CACHE_TTL_SECONDS, 60, 5),
    maxStaleSeconds: int(process.env.MARKET_CACHE_MAX_STALE_SECONDS, 900, 30),
    coinDetailTtlSeconds: int(process.env.COIN_DETAIL_CACHE_TTL_SECONDS, 300, 10),
    exchangeTtlSeconds: int(process.env.EXCHANGE_CACHE_TTL_SECONDS, 60, 10),
  },
  binance: {
    baseUrl: str(process.env.BINANCE_API_BASE_URL) ?? 'https://api.binance.com',
    timeoutMs: int(process.env.BINANCE_TIMEOUT_MS, 8_000, 1_000),
    whaleTradeMinUsd: num(process.env.WHALE_TRADE_MIN_USD, 250_000, 0),
  },
  ai: {
    provider: aiProvider,
    apiKey: str(process.env.AI_API_KEY),
    model:
      str(process.env.AI_MODEL) ??
      (aiProvider === 'anthropic' ? 'claude-sonnet-4-5' : 'gpt-4o-mini'),
    baseUrl:
      str(process.env.AI_BASE_URL) ??
      (aiProvider === 'anthropic' ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1'),
    timeoutMs: int(process.env.AI_TIMEOUT_MS, 20_000, 2_000),
    requestsPerMinute: int(process.env.AI_REQUESTS_PER_MINUTE, 6, 1),
    requestsPerDay: int(process.env.AI_REQUESTS_PER_DAY, 30, 1),
  },
  auth: {
    googleClientId: str(process.env.GOOGLE_CLIENT_ID),
    googleClientSecret: str(process.env.GOOGLE_CLIENT_SECRET),
    // Google sign-in stays disabled until a deployment supplies a strong secret.
    secret: str(process.env.NEXTAUTH_SECRET),
    url: str(process.env.NEXTAUTH_URL) ?? 'http://localhost:3000',
  },
  database: {
    url: str(process.env.DATABASE_URL) ?? 'file:./dev.db',
  },
} as const;

export const isGoogleAuthConfigured = Boolean(
  env.auth.googleClientId && env.auth.googleClientSecret && env.auth.secret,
);

export const isLlmConfigured = Boolean(env.ai.provider && env.ai.apiKey);

export const hasCoingeckoKey = Boolean(env.coingecko.apiKey);
