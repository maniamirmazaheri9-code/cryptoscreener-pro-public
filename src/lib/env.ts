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

/** Ranges CoinGlass accepts for the pair liquidation heatmap. */
const COINGLASS_RANGES = ['12h', '24h', '3d', '7d'] as const;

const coinglassRange = (() => {
  const raw = (str(process.env.COINGLASS_HEATMAP_RANGE) ?? '').toLowerCase();
  return (COINGLASS_RANGES as readonly string[]).includes(raw)
    ? (raw as (typeof COINGLASS_RANGES)[number])
    : '24h';
})();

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
  /**
   * CoinGlass API v4 (optional). With a key, the liquidation heatmap and the
   * net inflow/outflow panels switch from the keyless Binance-derived readings
   * to CoinGlass provider data. Endpoint access depends on the subscribed plan
   * (net flow needs Startup, the heatmap needs Professional).
   */
  coinglass: {
    apiKey: str(process.env.COINGLASS_API_KEY),
    baseUrl: str(process.env.COINGLASS_BASE_URL) ?? 'https://open-api-v4.coinglass.com',
    timeoutMs: int(process.env.COINGLASS_TIMEOUT_MS, 8_000, 1_000),
    maxRetries: int(process.env.COINGLASS_MAX_RETRIES, 1, 0),
    exchanges: str(process.env.COINGLASS_EXCHANGE_LIST) ?? 'Binance,Bybit,OKX',
    heatmapRange: coinglassRange,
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
    /**
     * Email-only development sign-in. Off unless explicitly enabled; it is meant
     * for demos and previews where Google OAuth is not configured yet.
     */
    devLogin: bool(process.env.AUTH_DEV_LOGIN, false),
  },
  database: {
    url: str(process.env.DATABASE_URL) ?? 'file:./dev.db',
  },
} as const;

export const isGoogleAuthConfigured = Boolean(
  env.auth.googleClientId && env.auth.googleClientSecret && env.auth.secret,
);

/**
 * Email-only development sign-in. Requires a session secret but no OAuth
 * credentials, so database-backed watchlists and preferences can be exercised
 * on a preview deployment. Never enable it on a public production site.
 */
export const isDevLoginEnabled = Boolean(env.auth.devLogin && env.auth.secret);

/** Any usable sign-in method (Google OAuth or the development provider). */
export const isAuthConfigured = isGoogleAuthConfigured || isDevLoginEnabled;

export const isLlmConfigured = Boolean(env.ai.provider && env.ai.apiKey);

export const hasCoingeckoKey = Boolean(env.coingecko.apiKey);

export const hasCoinglassKey = Boolean(env.coinglass.apiKey);
