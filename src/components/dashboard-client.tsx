'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { usePreferences } from '@/hooks/use-preferences';
import { useWatchlist } from '@/hooks/use-watchlist';
import { MarketOverview } from '@/components/market-overview';
import { StrategyPicks } from '@/components/strategy-picks';
import { ScreenerTable } from '@/components/screener-table';
import { NetFlowOverview } from '@/components/netflow-panel';
import { WhaleTradesOverview } from '@/components/whale-trades-panel';
import { LiquidationHeatmapPanel } from '@/components/liquidation-heatmap-panel';
import { Button } from '@/components/ui/button';

export function DashboardClient() {
  const { preferences, update } = usePreferences();
  const watchlist = useWatchlist();

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-gradient-to-br from-card via-card to-background p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
              Top 250 coins, ranked by transparent multi-factor scores
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Momentum, relative volume, trend, relative strength versus Bitcoin, liquidity and a
              volatility penalty — each 0–100, each explained, with missing data excluded rather than
              guessed. Built for swing horizons of days to weeks.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Refresh all
            </Button>
          </div>
        </div>
        <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-border bg-muted/30 p-2 text-[10px] leading-relaxed text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-warn" />
          Analytical screening only. Scores describe past price and volume statistics; they are not
          forecasts, recommendations or guarantees of any return.
        </p>
      </section>

      <MarketOverview />

      <StrategyPicks preferences={preferences} />

      <ScreenerTable preferences={preferences} onUpdate={update} watchlist={watchlist} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <NetFlowOverview />
        <WhaleTradesOverview />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <LiquidationHeatmapPanel />
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-base font-semibold">How the score works</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <li>
              <span className="text-foreground">Momentum (25%)</span> — weighted 24h / 7d / 30d price
              change through a logistic curve centred on 0%.
            </li>
            <li>
              <span className="text-foreground">Relative volume (20%)</span> — 24h turnover (volume ÷
              market cap) ranked against the whole universe.
            </li>
            <li>
              <span className="text-foreground">Trend (20%)</span> — price versus its 72-hour mean,
              the 7-day log-regression slope and position inside the 7-day range.
            </li>
            <li>
              <span className="text-foreground">Relative strength (20%)</span> — 7d/30d return minus
              Bitcoin&apos;s return over the same horizon.
            </li>
            <li>
              <span className="text-foreground">Liquidity (10%)</span> — dollar-volume percentile
              blended with market-cap rank.
            </li>
            <li>
              <span className="text-foreground">Volatility penalty (5%)</span> — realised hourly
              volatility, annualised; calmer coins score higher.
            </li>
            <li>
              Unavailable factors are excluded and the remaining weights re-normalised. Below 60% of
              the configured weight a coin is flagged and kept out of strategy picks.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
