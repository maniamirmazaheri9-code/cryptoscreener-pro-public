# CryptoScreener Pro

A responsive, English-language cryptocurrency screening dashboard for USD markets. It ranks CoinGecko market data with a transparent multi-factor methodology, provides versioned strategy picks, and keeps optional exchange and AI data explicitly labelled. This is an analytical screening tool only—not financial advice, an investment recommendation, or a promise of returns.

## Features

- CoinGecko top-250 market-cap universe (USD), real 90-day price/market-cap/volume history, and global market overview.
- 60-second market cache with request deduplication and an error-only stale fallback capped at 900 seconds. Data older than the configured ceiling is never returned as current.
- Distinct source states for missing, explicitly null, zero, invalid, and available CoinGecko numeric fields. Missing inputs are not silently coerced to zero.
- Searchable, sortable, filterable and paginated screener; full market fields are available in the horizontally scrollable table and coin detail pages.
- Six-factor 0–100 scoring, factor explanations, data coverage, warnings, confidence and versioned deterministic strategy picks.
- Coin detail pages with real historical data, technical indicators, and the official interactive TradingView Advanced Chart widget (real candles only).
- Persistent guest watchlists and preferences in validated localStorage; Google sign-in optionally syncs them with Prisma-backed account storage.
- Whale prints from Binance aggregated trades (side, size, price, exchange and timestamp); a missing pair or an upstream failure shows an explicit unavailable state.
- Net inflow/outflow from Binance spot taker buy/sell by default, or CoinGlass futures net flow (Binance + Bybit + OKX) the moment `COINGLASS_API_KEY` is set and the plan covers the endpoint.
- Liquidation heatmap: CoinGlass Model 1 when it is configured and available, otherwise a clearly marked *estimate* derived from real Binance traded volume. Neither claims to know actual liquidation orders or open interest, and the panel always names the model in use.
- Optional, server-side-only OpenAI or Anthropic commentary, one coin per request, with per-client minute and daily limits plus deterministic fallback.
- API request and response contracts are validated with Zod; upstream data is validated before it enters the scoring pipeline.

## Scoring methodology (v1.2.0)

All factor scores are 0–100. The default configured weights sum to 100; only available factors are used, and remaining weights are re-normalised. A factor with missing data is unavailable, not a score of zero. Scores below 60% data coverage are marked insufficient and excluded from strategy ranking.

| Factor | Weight | Calculation |
| --- | ---: | --- |
| Momentum | 25% | Available 24h/7d/30d percentage changes blended at 20/40/40, then mapped through a logistic curve centred at zero. |
| Relative volume | 20% | 24h volume divided by market cap, ranked by percentile across the screened universe; extremely thin volume is capped. |
| Trend | 20% | Price versus the recent hourly mean, 7-day log-regression slope, and location in the 7-day price range. |
| Relative strength vs BTC | 20% | Same-horizon coin return minus BTC return; 7-day is used when both are available, otherwise 30-day only when both are available. |
| Liquidity | 10% | Dollar-volume percentile blended with market-cap rank when rank is available. |
| Volatility penalty | 5% | Realised standard deviation of hourly log returns, annualised; higher realised volatility receives a lower score. |

Percentile ranking and bounded logistic transforms limit sensitivity to extreme values. Confidence combines factor coverage, source-data recency and the calculated score. It is a data-quality indicator, not a probability that a trade will succeed. Risk notes are mandatory for every selected coin.

## Strategy versions

All strategy definitions are versioned `1.0.0`; rankings tie-break deterministically by methodology score, market cap and CoinGecko ID.

- **Balanced Multi-Factor** — methodology weights (25/20/20/20/10/5), default top 15.
- **Momentum Focus** — momentum 45%, relative volume 25%, trend 15%, relative strength 10%, liquidity 5%, volatility 0%.
- **Trend + Relative Strength** — trend and relative strength 35% each, momentum 10%, relative volume 10%, liquidity 5%, volatility 5%.
- **High Score + Liquidity** — liquidity 30%, momentum 20%, relative volume/trend/relative strength 15% each, volatility 5%; built-in 24h volume floor is $5M unless overridden by the saved threshold.
- **Custom Weights** — sliders for the six supported factors; only existing factor data is reweighted.

The selection count is adjustable from 10 to 20 (default 15). The selected strategy, count and saved thresholds apply to dashboard picks, detail-page selection context and optional AI commentary.

## Data providers and the CoinGlass switch

The app is complete with no data keys at all. Adding `COINGLASS_API_KEY` upgrades two panels and changes nothing else.

| Panel | Default (no key) | With `COINGLASS_API_KEY` |
| --- | --- | --- |
| Whale trades | Binance `aggTrades` prints above the notional filter | unchanged — only real executed prints are shown |
| Net inflow / outflow | Binance spot taker-buy vs taker-sell quote volume | `GET /api/futures/coin/netflow` (taker buy − taker sell across Binance, Bybit, OKX) |
| Liquidation heatmap | local estimate from 7 days of Binance 1h traded volume | `GET /api/futures/liquidation/heatmap/model1` (CoinGlass model) |

- CoinGlass plans differ per endpoint: net flow needs **Startup**, the pair liquidation heatmap needs **Professional**. A key without that access returns HTTP 403, which the app surfaces verbatim.
- A rejected key or plan is remembered for 10 minutes, so a misconfigured deployment does not hammer the API; meanwhile the Binance readings keep working.
- Every panel states which provider produced it, and the API `meta.provider` string records it (for example `coingecko:public + coinglass:futures-netflow`).
- CoinGlass heatmap intensity is a **model output**, not a dollar amount: the UI prints the provider note and never adds a currency symbol to it.

## Market-data notes and limitations

- CoinGecko is the primary source. A keyless public endpoint is used by default and may be rate-limited. When enabled, CoinCap is a degraded real-data fallback; unavailable fields remain null and affected factors are excluded. CoinCap does not supply per-asset update times, so the app does not invent a timestamp.
- Historical detail charts and indicators use CoinGecko's real market-chart response. If it is unavailable, the page shows missing history rather than generating prices.
- Whale trades are the largest recent Binance `aggTrades` prints sampled from up to 1,000 records, with a default $250,000 USDT-notional threshold. If fewer than five prints clear the threshold, the sampled largest prints are shown and the adjusted threshold is disclosed. USDT notional is displayed as a USD approximation.
- Net inflow/outflow is **taker buy versus taker sell volume**. By default that is Binance spot quote volume from candles; with CoinGlass it is futures net flow aggregated over Binance, Bybit and OKX. Either way it is trading-pressure data, not blockchain transfers, exchange-wallet flows, or proof of funds moving on/off an exchange.
- Liquidation clusters are **estimates**, not observed liquidation orders. The keyless view bins seven days of real hourly traded volume and projects hypothetical 5x/10x/25x/50x/100x levels; the CoinGlass view is that provider's own model. Open interest, actual position entries, cross-margin offsets and exchange liquidation engines are not observable here. Do not treat these levels as confirmed.
- TradingView's official widget loads from TradingView and requires network access; some symbols may not have a Binance USDT chart. No local or synthetic candle substitute is drawn.
- The in-memory cache and AI request counters are per process and are not shared across multiple production instances. The cache has a Redis-compatible replacement interface; production-wide AI quotas require a shared rate-limit store.
- SQLite is suitable for development only. Container files are ephemeral on hosted serverless deployments; use a managed PostgreSQL database for durable account data.
- Google OAuth and AI are optional. Guest mode and deterministic analysis remain usable without those credentials.

## Setup

Requirements: Node.js 20+ and npm.

```bash
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev
npm run dev
```

Open `http://localhost:3000`. Public CoinGecko and Binance endpoints work without credentials, subject to their availability and rate limits. If the database is not running, the application continues in guest mode.

## Commands

```bash
npm run dev
npm run typecheck
npm run test
npm run lint
npm run build
npm run start
npx prisma migrate dev
npx prisma generate
```

Vitest tests are under `tests/`; the production Next.js build performs the framework's type validation. Run the other commands separately in your environment when verifying a release.

## Environment variables

All values are server-side. Never prefix credentials with `NEXT_PUBLIC_` and never commit `.env`.

| Variable | Default / purpose |
| --- | --- |
| `COINGECKO_API_KEY` | Optional Demo/Pro key; blank uses the public endpoint. |
| `COINGECKO_API_BASE_URL` | `https://api.coingecko.com/api/v3`; use the Pro URL for a Pro key. |
| `COINGECKO_API_PLAN` | `demo`, `pro`, or `none`; selects the appropriate key header. |
| `COINGECKO_TIMEOUT_MS` | `10000`; per-request timeout. |
| `COINGECKO_MAX_RETRIES` | `3`; bounded retries with exponential backoff and jitter. |
| `ENABLE_FALLBACK_PROVIDER` | `true`; permit degraded CoinCap data when CoinGecko fails. |
| `COINCAP_API_BASE_URL` | `https://api.coincap.io/v2`. |
| `MARKET_CACHE_TTL_SECONDS` | `60`; top-market cache target. |
| `MARKET_CACHE_MAX_STALE_SECONDS` | `900`; hard stale-data ceiling. |
| `COIN_DETAIL_CACHE_TTL_SECONDS` | `300`; real history cache. |
| `EXCHANGE_CACHE_TTL_SECONDS` | `60`; exchange data cache. |
| `BINANCE_API_BASE_URL` | `https://api.binance.com`; public endpoints need no API key. |
| `BINANCE_TIMEOUT_MS` | `8000`. |
| `WHALE_TRADE_MIN_USD` | `250000`; minimum USDT notional for a whale print. |
| `COINGLASS_API_KEY` | Optional CoinGlass API v4 key; blank keeps the keyless Binance readings. |
| `COINGLASS_BASE_URL` | `https://open-api-v4.coinglass.com`. |
| `COINGLASS_TIMEOUT_MS` | `8000`; per-request timeout. |
| `COINGLASS_MAX_RETRIES` | `1`. |
| `COINGLASS_EXCHANGE_LIST` | `Binance,Bybit,OKX`; exchanges aggregated by the net-flow endpoint. |
| `COINGLASS_HEATMAP_RANGE` | `24h` (`12h`, `24h`, `3d`, `7d`); heatmap window. |
| `GOOGLE_CLIENT_ID` | Optional OAuth 2.0 Client ID from Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | Optional OAuth client secret; server-only. |
| `NEXTAUTH_SECRET` | Strong random secret; required with Google credentials. Generate with `openssl rand -base64 32`. |
| `NEXTAUTH_URL` | `http://localhost:3000`; deployed origin in production. |
| `AUTH_DEV_LOGIN` | `0`; set `1` to enable the email-only development sign-in (no password). Previews and local development only. |
| `DATABASE_URL` | `file:./dev.db` for local SQLite. |
| `AI_PROVIDER` | Blank, `openai`, or `anthropic`; blank disables the LLM. |
| `AI_API_KEY` | Optional server-side key for the selected AI provider. |
| `AI_MODEL` | Optional model override; defaults to `gpt-4o-mini` or `claude-sonnet-4-5`. |
| `AI_BASE_URL` | Optional provider API base URL override. |
| `AI_TIMEOUT_MS` | `20000`. |
| `AI_REQUESTS_PER_MINUTE` | `6`; per-process, per-client LLM request limit. |
| `AI_REQUESTS_PER_DAY` | `30`; per-process, per-client daily LLM request ceiling. |

Whale trades always come from Binance public market endpoints. Net flow and the liquidation heatmap use CoinGlass when `COINGLASS_API_KEY` is present and its plan covers the endpoint, and fall back to the keyless Binance readings otherwise. No CryptoMeter, on-chain flow or whale-feed key is used.

## Google OAuth setup

1. Create an OAuth consent screen and Web application credential in [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, and `NEXTAUTH_URL` in the server environment.
3. Add the exact redirect URI `{NEXTAUTH_URL}/api/auth/callback/google` to the Google credential.
4. Restart/redeploy. When OAuth is not configured, the app reports Guest mode and all screening features remain available.
5. On first sign-in, the guest watchlist is merged into the account; subsequent watchlist and preference changes are mirrored to Prisma when the database is available.

### Development sign-in (previews only)

Set `AUTH_DEV_LOGIN=1` together with `NEXTAUTH_SECRET` to enable an email-only sign-in with **no password**. It exists so the Prisma-backed watchlist, preferences and merge-on-sign-in can be exercised before Google OAuth exists. Anyone who can reach the deployment can sign in as any address, so keep it off (`AUTH_DEV_LOGIN=0`) on a public site. The container enables it by default because previews are private.

### CoinGlass setup

1. Create an account at [coinglass.com](https://www.coinglass.com/pricing) and subscribe to an API plan. Net flow requires **Startup**; the liquidation heatmap requires **Professional**.
2. Copy the API key from the CoinGlass user center into `COINGLASS_API_KEY` (server-side only).
3. Restart/redeploy. The net-flow and heatmap panels switch to CoinGlass and label themselves accordingly; the API `meta.provider` string records the switch.
4. If the plan does not cover an endpoint, the response is a 403 and the app says so, then keeps serving the Binance fallback. Check `GET /api/health` for `features.coinglass`.

## PostgreSQL deployment

The checked-in Prisma schema and migration are SQLite for zero-setup development. For production, set the datasource provider in `prisma/schema.prisma` to `postgresql`, provide a managed `DATABASE_URL`, and create/apply migrations for that PostgreSQL schema. Do not apply the SQLite migration to PostgreSQL. Keep the database credential server-side. The included container runs on `$PORT` (default 8080); its entrypoint generates an ephemeral `NEXTAUTH_SECRET` when none is supplied, enables the development sign-in unless `AUTH_DEV_LOGIN=0`, applies the schema (`prisma migrate deploy`, then `prisma db push` as a fallback) and starts the server. A database failure is non-fatal: the app then serves guest mode only. Container files are ephemeral, so durable production storage must be external.

## API routes

- `GET /api/health`
- `GET /api/global`
- `GET /api/coins` — search, sort, filters, paging and explicit IDs.
- `GET /api/coins/[id]` — history, indicators, factors, active-strategy context and advanced-data panels.
- `GET /api/strategy-picks` — strategy, count, threshold and weight query options.
- `GET /api/whale-trades` and `GET /api/whale-trades/[coinId]`
- `GET /api/net-flow` and `GET /api/net-flow/[coinId]`
- `GET /api/liquidation-heatmap`
- `/api/auth/[...nextauth]`
- `GET`/`POST /api/user/watchlist`
- `GET`/`PUT /api/user/preferences`
- `POST /api/ai-analysis`

Success responses use `{ data, meta }`, with cache age, stale flag, source and warnings where applicable. Errors use a safe `{ error: { message, code } }` response.

## Optional roadmap

Not included: score-history snapshots, configurable alerts, a real news feed, and a custom formula/condition strategy builder. Custom factor weighting is included, but it is not a free-form strategy language.
