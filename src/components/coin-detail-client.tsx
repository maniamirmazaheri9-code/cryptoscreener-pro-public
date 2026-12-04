'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, ScoreBadge } from '@/components/states';
import { FreshnessBadge, WarningBanner } from '@/components/freshness-badge';
import { WatchlistButton } from '@/components/watchlist-button';
import { FactorBars } from '@/components/factor-breakdown';
import { TradingViewChart } from '@/components/tradingview-chart';
import { NetFlowCard } from '@/components/netflow-panel';
import { WhaleTradesCard } from '@/components/whale-trades-panel';
import { LiquidationHeatmapPanel } from '@/components/liquidation-heatmap-panel';
import { AiAnalysisPanel } from '@/components/ai-analysis-panel';
import { useApi } from '@/hooks/use-api';
import { useWatchlist } from '@/hooks/use-watchlist';
import { usePreferences } from '@/hooks/use-preferences';
import {
  changeTone,
  formatCompactUsd,
  formatDateTime,
  formatNumber,
  formatPercent,
  formatUsd,
  toneClass,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CoinDetailResponse, Indicators } from '@/lib/types';

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const width = 320;
  const height = 64;
  const step = width / (points.length - 1);
  const path = points
    .map((price, index) => {
      const x = index * step;
      const y = height - ((price - min) / span) * height;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
  const rising = points[points.length - 1] >= points[0];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-16 w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label="Historical price sparkline"
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        className={rising ? 'text-bull' : 'text-bear'}
      />
    </svg>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-card/60 p-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn('mt-0.5 font-mono text-xs font-semibold tabular-nums', tone)}>{value}</p>
    </div>
  );
}

function IndicatorsCard({ indicators }: { indicators: Indicators }) {
  const trendTone =
    indicators.trendLabel === 'bullish'
      ? 'text-bull'
      : indicators.trendLabel === 'bearish'
        ? 'text-bear'
        : 'text-muted-foreground';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Technical indicators</CardTitle>
        <CardDescription>
          Computed from real daily closes (90 days). ATR uses close-to-close ranges because the free
          price history has no OHLC.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Metric label="SMA 20" value={formatUsd(indicators.sma20)} />
          <Metric label="SMA 50" value={formatUsd(indicators.sma50)} />
          <Metric label="EMA 12" value={formatUsd(indicators.ema12)} />
          <Metric label="EMA 26" value={formatUsd(indicators.ema26)} />
          <Metric
            label="RSI 14"
            value={indicators.rsi14 !== null ? formatNumber(indicators.rsi14, 1) : '—'}
            tone={
              indicators.rsi14 === null
                ? undefined
                : indicators.rsi14 > 70
                  ? 'text-bear'
                  : indicators.rsi14 < 30
                    ? 'text-bull'
                    : undefined
            }
          />
          <Metric
            label="MACD hist."
            value={indicators.macdHistogram !== null ? formatNumber(indicators.macdHistogram, 4) : '—'}
            tone={
              indicators.macdHistogram === null
                ? undefined
                : indicators.macdHistogram > 0
                  ? 'text-bull'
                  : 'text-bear'
            }
          />
          <Metric
            label="Bollinger upper"
            value={formatUsd(indicators.bollingerUpper)}
          />
          <Metric label="Bollinger lower" value={formatUsd(indicators.bollingerLower)} />
          <Metric
            label="ATR 14 %"
            value={indicators.atr14Percent !== null ? `${formatNumber(indicators.atr14Percent, 2)}%` : '—'}
          />
          <Metric
            label="Volatility (ann.)"
            value={
              indicators.annualizedVolatility !== null
                ? `${formatNumber(indicators.annualizedVolatility, 1)}%`
                : '—'
            }
          />
          <Metric
            label="Max drawdown 90d"
            value={indicators.maxDrawdown !== null ? `${formatNumber(indicators.maxDrawdown, 1)}%` : '—'}
            tone="text-bear"
          />
          <Metric
            label="Trend"
            value={indicators.trendLabel}
            tone={trendTone}
          />
        </div>
      </CardContent>
    </Card>
  );
}

export function CoinDetailClient({ coinId }: { coinId: string }) {
  const { preferences } = usePreferences();
  const detailUrl = useMemo(() => {
    const params = new URLSearchParams({
      strategy: preferences.strategyId,
      count: String(preferences.selectCount),
      minScore: String(preferences.minScore),
      minVolumeUsd: String(preferences.minVolumeUsd),
    });
    if (preferences.strategyId === 'custom' || preferences.strategyId === 'balanced') {
      Object.entries(preferences.customWeights).forEach(([key, value]) => {
        params.set(key, String(value));
      });
    }
    return `/api/coins/${encodeURIComponent(coinId)}?${params.toString()}`;
  }, [
    coinId,
    preferences.strategyId,
    preferences.selectCount,
    preferences.minScore,
    preferences.minVolumeUsd,
    preferences.customWeights,
  ]);
  const { data, meta, error, loading, refetch } = useApi<CoinDetailResponse['data']>(detailUrl, {
    refreshMs: 60_000,
  });
  const watchlist = useWatchlist();

  if (loading && !data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <Skeleton className="h-80 w-full lg:col-span-2" />
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <ErrorState
        title="Coin detail unavailable"
        message={error}
        onRetry={refetch}
      />
    );
  }

  if (!data) return null;

  const { scored, history, indicators, pick, netFlow, whaleTrades, liquidation } = data;
  const coin = scored.coin;
  const prices = history.map((point) => point.price);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Button asChild size="sm" variant="ghost" className="-ml-2">
                <Link href="/">
                  <ArrowLeft className="h-4 w-4" />
                  <span className="sr-only">Back to screener</span>
                </Link>
              </Button>
              {coin.image ? (
                <img src={coin.image} alt="" className="h-10 w-10 rounded-full bg-muted" />
              ) : null}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-semibold tracking-tight">{coin.name}</h1>
                  <Badge variant="outline" className="font-mono text-[10px] uppercase">
                    {coin.symbol}
                  </Badge>
                  {coin.marketCapRank !== null ? (
                    <Badge variant="secondary" className="text-[10px] font-normal">
                      rank #{coin.marketCapRank}
                    </Badge>
                  ) : null}
                  <Badge variant="outline" className="text-[10px] font-normal">
                    {scored.dataQuality} data
                  </Badge>
                </div>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                  {formatUsd(coin.price)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Provider last updated {formatDateTime(coin.lastUpdated)} · provider {coin.provider}
                  {coin.dataStates?.current_price
                    ? ` · price field: ${coin.dataStates.current_price}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <WatchlistButton
                active={watchlist.has(coin.id)}
                onToggle={() =>
                  watchlist.toggle({
                    coinId: coin.id,
                    symbol: coin.symbol.toUpperCase(),
                    name: coin.name,
                  })
                }
                label={`${coin.name} (${coin.symbol.toUpperCase()})`}
                className="h-9 w-9"
              />
              <Button asChild size="sm" variant="outline">
                <a
                  href={`https://www.coingecko.com/en/coins/${encodeURIComponent(coin.id)}`}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  CoinGecko
                  <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                </a>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            <Metric
              label="24h"
              value={formatPercent(coin.change24h)}
              tone={toneClass(changeTone(coin.change24h))}
            />
            <Metric
              label="7d"
              value={formatPercent(coin.change7d)}
              tone={toneClass(changeTone(coin.change7d))}
            />
            <Metric
              label="30d"
              value={formatPercent(coin.change30d)}
              tone={toneClass(changeTone(coin.change30d))}
            />
            <Metric label="24h volume" value={formatCompactUsd(coin.volume24h)} />
            <Metric label="Market cap" value={formatCompactUsd(coin.marketCap)} />
            <Metric
              label="From ATH"
              value={formatPercent(coin.athChangePercentage)}
              tone={toneClass(changeTone(coin.athChangePercentage))}
            />
          </div>

          {prices.length > 1 ? (
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                90-day price history ({prices.length} points)
              </p>
              <Sparkline points={prices} />
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <FreshnessBadge meta={meta} label={meta?.provider} />
          </div>

          {meta ? <WarningBanner warnings={meta.warnings} /> : null}
          {scored.warnings.length > 0 ? <WarningBanner warnings={scored.warnings} /> : null}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>TradingView chart</CardTitle>
            <CardDescription>
              Official Advanced Chart widget — real, interactive candlesticks.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TradingViewChart symbol={coin.symbol} height={440} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Score &amp; confidence</CardTitle>
            <CardDescription>
              Methodology {scored.methodologyVersion} · {Math.round(scored.coverage * 100)}% factor
              coverage
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ScoreBadge score={scored.score} confidence={scored.confidence} size="lg" />
            <FactorBars factors={scored.factors} />
          </CardContent>
        </Card>
      </div>

      {pick ? (
        <Card className="border-primary/25">
          <CardHeader>
            <CardTitle>Strategy selection</CardTitle>
            <CardDescription>
              Rank #{pick.rank} · strategy score {pick.strategyScore.toFixed(1)}/100 · confidence{' '}
              {pick.confidenceScore.toFixed(1)}/100
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-[11px] font-medium text-foreground">Why it was selected</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {pick.selectionReason}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {pick.keyFactors.map((factor) => (
                <Badge key={factor.label} variant="secondary" className="font-normal">
                  {factor.label} {factor.score} · {factor.weight}%
                </Badge>
              ))}
            </div>

            <div>
              <p className="text-[11px] font-medium text-warn">Risk notes</p>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-muted-foreground">
                {pick.riskNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-4 text-[11px] text-muted-foreground">
            This coin is not in the current top strategy picks. Its score and factor breakdown are
            still shown above; selection reasons only exist for coins the active strategy ranked.
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <NetFlowCard netFlow={netFlow} />
        <WhaleTradesCard whaleTrades={whaleTrades} />
      </div>

      <LiquidationHeatmapPanel defaultCoin={coin.symbol.toUpperCase()} showSelector={false} />

      <IndicatorsCard indicators={indicators} />

      <AiAnalysisPanel
        coinId={coin.id}
        symbol={coin.symbol.toUpperCase()}
        defaultEnabled={preferences.aiEnabled}
        strategyId={preferences.strategyId}
        customWeights={preferences.customWeights}
        selectCount={preferences.selectCount}
        minScore={preferences.minScore}
        minVolumeUsd={preferences.minVolumeUsd}
      />

      <p className="px-1 text-[10px] leading-relaxed text-muted-foreground">
        Figures on this page come from CoinGecko (market data and history), Binance public spot
        endpoints (whale trades and, without a CoinGlass key, flow and heatmap inputs) and, when
        configured, CoinGlass API v4 (net flow and liquidation model). Nothing is simulated.
        Analytical screening only — not investment advice.
      </p>
    </div>
  );
}
