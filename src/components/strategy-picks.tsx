'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { ChevronDown, Target } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, ScoreBadge } from '@/components/states';
import { FreshnessBadge } from '@/components/freshness-badge';
import { useApi } from '@/hooks/use-api';
import { changeTone, formatPercent, formatUsd, toneClass } from '@/lib/format';
import type { Preferences, StrategyPicksResponse } from '@/lib/types';
import { cn } from '@/lib/utils';

export function StrategyPicks({
  preferences,
  onOpenSettings,
}: {
  preferences: Preferences;
  onOpenSettings?: () => void;
}) {
  const url = useMemo(() => {
    const params = new URLSearchParams();
    params.set('strategy', preferences.strategyId);
    params.set('count', String(preferences.selectCount));
    params.set('minScore', String(preferences.minScore));
    params.set('minVolumeUsd', String(preferences.minVolumeUsd));
    if (preferences.strategyId === 'custom' || preferences.strategyId === 'balanced') {
      Object.entries(preferences.customWeights).forEach(([key, value]) => {
        params.set(key, String(value));
      });
    }
    return `/api/strategy-picks?${params.toString()}`;
  }, [
    preferences.strategyId,
    preferences.selectCount,
    preferences.minScore,
    preferences.minVolumeUsd,
    preferences.customWeights,
  ]);

  const { data, meta, error, loading, refetch } = useApi<StrategyPicksResponse['data']>(url, {
    refreshMs: 60_000,
  });

  const picks = data?.picks ?? [];

  return (
    <Card className="border-primary/25">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Target className="h-4 w-4 text-primary" />
              Strategy Picks
            </CardTitle>
            <CardDescription>
              {data
                ? `${data.strategy.name} v${data.strategy.version} · top ${picks.length} of ${data.universeSize} coins · methodology ${data.methodologyVersion}`
                : 'Ranking the screened universe with the active strategy.'}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <FreshnessBadge meta={meta} />
            {onOpenSettings ? (
              <Button size="sm" variant="outline" onClick={onOpenSettings}>
                Change strategy
              </Button>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-2">
        {loading && !data ? (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-32 w-full" />
            ))}
          </div>
        ) : null}

        {error && !data ? (
          <ErrorState message={error} onRetry={refetch} title="Strategy picks unavailable" />
        ) : null}

        {!loading && data && picks.length === 0 ? (
          <EmptyState
            title="No coin passed this strategy"
            message="The strategy's minimum score or liquidity threshold filtered every coin in the current snapshot."
            action={
              onOpenSettings ? (
                <Button size="sm" variant="outline" onClick={onOpenSettings}>
                  Adjust thresholds
                </Button>
              ) : null
            }
          />
        ) : null}

        {picks.length > 0 ? (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {picks.map((pick) => (
              <div
                key={pick.coinId}
                className="rounded-lg border border-border/70 bg-card/60 p-3 transition-colors hover:border-primary/30"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/15 font-mono text-[11px] font-semibold text-primary">
                      {pick.rank}
                    </span>
                    {pick.image ? (
                      <img src={pick.image} alt="" className="h-6 w-6 rounded-full bg-muted" />
                    ) : null}
                    <div className="min-w-0">
                      <Link
                        href={`/coins/${pick.coinId}`}
                        className="block truncate text-xs font-semibold hover:underline"
                      >
                        {pick.name}
                      </Link>
                      <p className="text-[10px] uppercase text-muted-foreground">
                        {pick.symbol} · {formatUsd(pick.price)}
                      </p>
                    </div>
                  </div>
                  <ScoreBadge score={pick.strategyScore} confidence={pick.confidenceScore} />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className={cn('font-mono', toneClass(changeTone(pick.change24h)))}>
                    24h {formatPercent(pick.change24h)}
                  </span>
                  <span className={cn('font-mono', toneClass(changeTone(pick.change7d)))}>
                    7d {formatPercent(pick.change7d)}
                  </span>
                  {pick.keyFactors.slice(0, 2).map((factor) => (
                    <Badge key={factor.label} variant="secondary" className="font-normal text-[10px]">
                      {factor.label} {factor.score}
                    </Badge>
                  ))}
                </div>

                <div className="mt-2 space-y-1">
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-1 text-[10px] font-medium text-primary">
                      <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                      Why it was selected
                    </summary>
                    <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                      {pick.selectionReason}
                    </p>
                  </details>

                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-1 text-[10px] font-medium text-warn">
                      <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                      Risk notes ({pick.riskNotes.length})
                    </summary>
                    <ul className="mt-1 list-disc space-y-0.5 pl-3 text-[10px] leading-relaxed text-muted-foreground">
                      {pick.riskNotes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </details>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {data?.btc ? (
          <p className="text-[10px] text-muted-foreground">
            Benchmark: BTC 7d {formatPercent(data.btc.change7d)} · 30d{' '}
            {formatPercent(data.btc.change30d)}. Selection reasons and risk notes are generated
            deterministically from the scores above; they are not investment advice.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
