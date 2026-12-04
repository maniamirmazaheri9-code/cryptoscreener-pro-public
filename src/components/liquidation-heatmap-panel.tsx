'use client';

import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useApi } from '@/hooks/use-api';
import { ErrorState, LoadingBlock, UnavailableNotice } from '@/components/states';
import { formatCompactUsd, formatPercent, formatUsd } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { LiquidationHeatmapResponse } from '@/lib/types';

export function LiquidationHeatmapPanel({
  defaultCoin = 'BTC',
  showSelector = true,
}: {
  defaultCoin?: string;
  showSelector?: boolean;
}) {
  const [coin, setCoin] = useState(defaultCoin.toUpperCase());
  const { data, error, loading, refetch } = useApi<LiquidationHeatmapResponse['data']>(
    `/api/liquidation-heatmap?coin=${encodeURIComponent(coin)}`,
    { refreshMs: 240_000 },
  );

  const heatmap = data?.default ?? null;
  const majors = data?.majors ?? [];
  const isCoinglass = heatmap?.model === 'coinglass-model1';

  const levels = useMemo(() => {
    if (!heatmap) return [];
    return [...heatmap.levels].sort((a, b) => b.price - a.price);
  }, [heatmap]);

  return (
    <Card>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              Liquidation Heatmap
              <Badge variant={isCoinglass ? 'default' : 'warn'} className="font-normal">
                {isCoinglass ? `${heatmap?.provider ?? 'CoinGlass'} Model 1` : 'Estimated'}
              </Badge>
            </CardTitle>
            <CardDescription>
              {isCoinglass
                ? `Liquidation model clusters near the mark price, aggregated by ${heatmap?.provider ?? 'CoinGlass'} — a model output, not exchange order-book data.`
                : `Trade-volume implied liquidation clusters from ${heatmap?.exchange ?? 'Binance'} 1h candles (7 days) — not exchange order-book data.`}
            </CardDescription>
          </div>
          {heatmap?.currentPrice ? (
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Mark price
              </p>
              <p className="font-mono text-sm font-semibold">{formatUsd(heatmap.currentPrice)}</p>
            </div>
          ) : null}
        </div>

        {showSelector ? (
          <div className="-mx-1 flex flex-wrap items-center gap-1 overflow-x-auto px-1">
            {majors.map((major) => (
              <button
                key={major.symbol}
                type="button"
                onClick={() => setCoin(major.symbol)}
                className={cn(
                  'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                  major.symbol.toUpperCase() === coin
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
                )}
              >
                {major.symbol.toUpperCase()}
              </button>
            ))}
          </div>
        ) : null}
      </CardHeader>

      <CardContent>
        {loading && !heatmap ? <LoadingBlock label="Estimating liquidation clusters" /> : null}

        {error && !heatmap ? (
          <ErrorState message={error} onRetry={refetch} title="Heatmap unavailable" />
        ) : null}

        {heatmap && !heatmap.available ? (
          <UnavailableNotice reason={heatmap.reason} />
        ) : null}

        {heatmap && heatmap.available ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-bear" /> long liquidations (below price)
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-bull" /> short liquidations (above price)
              </span>
              <span>{levels.length} clusters</span>
            </div>

            <div className="max-h-[360px] space-y-1 overflow-y-auto pr-1 scrollbar-thin">
              {levels.map((level) => {
                const isLong = level.side === 'long';
                return (
                  <div
                    key={`${level.side}-${level.leverage}-${level.price}`}
                    className="flex items-center gap-2 text-[11px]"
                  >
                    <span className="w-20 shrink-0 font-mono tabular-nums text-foreground/90">
                      {formatUsd(level.price)}
                    </span>
                    <span className="w-10 shrink-0 font-mono text-[10px] text-muted-foreground">
                      {level.leverage > 0 ? `${level.leverage}x` : 'agg'}
                    </span>
                    <div className="relative h-3 flex-1 overflow-hidden rounded-sm bg-muted/50">
                      <div
                        className={cn(
                          'h-full rounded-sm',
                          isLong ? 'bg-bear/70' : 'bg-bull/70',
                        )}
                        style={{ width: `${Math.max(3, level.intensity)}%` }}
                      />
                    </div>
                    <span
                      className={cn(
                        'w-16 shrink-0 text-right font-mono tabular-nums',
                        isLong ? 'text-bear' : 'text-bull',
                      )}
                    >
                      {formatPercent(level.distancePercent, 1)}
                    </span>
                    <span className="w-10 shrink-0 text-right font-mono text-[10px] text-muted-foreground">
                      {level.intensity.toFixed(0)}
                    </span>
                  </div>
                );
              })}
            </div>

            {heatmap.priceBuckets.length > 0 ? (
              <p className="text-[10px] text-muted-foreground">
                Traded volume buckets analysed: {heatmap.priceBuckets.length} · total{' '}
                {formatCompactUsd(
                  heatmap.priceBuckets.reduce((sum, bucket) => sum + bucket.volumeUsd, 0),
                )}
              </p>
            ) : null}

            {heatmap.providerNote ? (
              <p className="rounded-md border border-warn/30 bg-warn/5 p-2 text-[10px] leading-relaxed text-muted-foreground">
                {heatmap.providerNote}
              </p>
            ) : null}

            <p className="rounded-md border border-border bg-muted/30 p-2 text-[10px] leading-relaxed text-muted-foreground">
              {heatmap.method} {heatmap.disclaimer}
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
