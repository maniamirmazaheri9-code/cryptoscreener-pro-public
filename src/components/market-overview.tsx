'use client';

import { ArrowDownRight, ArrowUpRight, BarChart3, Bitcoin, TrendingDown, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useApi } from '@/hooks/use-api';
import { ErrorState } from '@/components/states';
import { FreshnessBadge } from '@/components/freshness-badge';
import {
  changeTone,
  formatCompactUsd,
  formatNumber,
  formatPercent,
  toneClass,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { GlobalResponse } from '@/lib/types';

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-card/60 p-3">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn('mt-1 font-mono text-sm font-semibold tabular-nums', tone)}>{value}</p>
      {hint ? <p className="mt-0.5 text-[10px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function MarketOverview() {
  const { data, meta, error, loading, refetch } = useApi<GlobalResponse['data']>('/api/global', {
    refreshMs: 120_000,
  });

  return (
    <Card>
      <CardHeader className="gap-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              Market overview
            </CardTitle>
            <CardDescription>
              Aggregate of the screened universe plus the global market endpoint.
            </CardDescription>
          </div>
          <FreshnessBadge meta={meta} />
        </div>
      </CardHeader>

      <CardContent>
        {error && !data ? (
          <ErrorState message={error} onRetry={refetch} title="Market overview unavailable" />
        ) : null}

        {loading && !data ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-16 w-full" />
            ))}
          </div>
        ) : null}

        {data ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Stat
                label="Total market cap"
                value={formatCompactUsd(data.totalMarketCapUsd)}
                hint={
                  data.marketCapChange24h !== null ? (
                    <span className={toneClass(changeTone(data.marketCapChange24h))}>
                      {formatPercent(data.marketCapChange24h)} 24h
                    </span>
                  ) : (
                    '24h change unavailable'
                  )
                }
              />
              <Stat label="24h volume" value={formatCompactUsd(data.totalVolumeUsd)} />
              <Stat
                label="BTC dominance"
                value={data.btcDominance !== null ? `${formatNumber(data.btcDominance, 1)}%` : '—'}
                hint={
                  data.ethDominance !== null
                    ? `ETH ${formatNumber(data.ethDominance, 1)}%`
                    : undefined
                }
              />
              <Stat
                label="Breadth (24h)"
                value={`${data.bullishCount} up / ${data.bearishCount} down`}
                hint={`${data.coinsTracked} coins tracked`}
              />
              <Stat
                label="Median score"
                value={data.medianScore !== null ? formatNumber(data.medianScore, 1) : '—'}
                hint="across scored coins"
              />
              <Stat
                label="Active assets"
                value={data.activeCryptocurrencies !== null ? formatNumber(data.activeCryptocurrencies, 0) : '—'}
                hint="global endpoint"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border border-bull/25 bg-bull/5 p-2.5">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-bull" />
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Top 24h gainer
                    </p>
                    <p className="text-xs font-medium">
                      {data.topGainer ? `${data.topGainer.name} (${data.topGainer.symbol})` : '—'}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-bull">
                  {data.topGainer ? formatPercent(data.topGainer.change24h) : '—'}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-bear/25 bg-bear/5 p-2.5">
                <div className="flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-bear" />
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Top 24h loser
                    </p>
                    <p className="text-xs font-medium">
                      {data.topLoser ? `${data.topLoser.name} (${data.topLoser.symbol})` : '—'}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-bear">
                  {data.topLoser ? formatPercent(data.topLoser.change24h) : '—'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
              <Badge variant="outline" className="gap-1 font-normal">
                <Bitcoin className="h-3 w-3" /> USD quote
              </Badge>
              <span className="flex items-center gap-1">
                <ArrowUpRight className="h-3 w-3 text-bull" /> inflow pressure
              </span>
              <span className="flex items-center gap-1">
                <ArrowDownRight className="h-3 w-3 text-bear" /> outflow pressure
              </span>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
