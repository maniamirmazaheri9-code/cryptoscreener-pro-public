'use client';

import Link from 'next/link';
import { Trash2, Star } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, ScoreBadge } from '@/components/states';
import { WatchlistButton } from '@/components/watchlist-button';
import { useWatchlist } from '@/hooks/use-watchlist';
import { useAuth } from '@/hooks/use-auth';
import { useApi } from '@/hooks/use-api';
import { changeTone, formatCompactUsd, formatPercent, formatUsd, toneClass } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CoinsResponse } from '@/lib/types';

export function WatchlistClient() {
  const watchlist = useWatchlist();
  const { status, user } = useAuth();

  const url = useMemo(() => {
    if (watchlist.coinIds.length === 0) return null;
    const params = new URLSearchParams();
    params.set('ids', watchlist.coinIds.join(','));
    params.set('pageSize', '250');
    params.set('sort', 'marketCap');
    params.set('order', 'desc');
    return `/api/coins?${params.toString()}`;
  }, [watchlist.coinIds]);

  const { data, error, loading, refetch } = useApi<CoinsResponse['data']>(url, {
    refreshMs: 60_000,
    enabled: url !== null,
  });

  const coins = data?.coins ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="gap-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Star className="h-4 w-4 text-warn" />
                Watchlist
              </CardTitle>
              <CardDescription>
                {watchlist.count} coin{watchlist.count === 1 ? '' : 's'} ·{' '}
                {status === 'authenticated'
                  ? `synced to ${user?.email ?? 'your account'}`
                  : 'stored in this browser only'}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-normal">
                {status === 'authenticated' ? 'Database' : 'localStorage'}
              </Badge>
              {watchlist.count > 0 ? (
                <Button size="sm" variant="outline" onClick={() => watchlist.clear()}>
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Clear
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {status === 'unauthenticated' ? (
            <p className="rounded-lg border border-border bg-muted/30 p-2 text-[10px] leading-relaxed text-muted-foreground">
              Guest mode: the list is validated and stored in this browser. Sign in with Google and it
              is merged into your account automatically — nothing is uploaded until you sign in.
            </p>
          ) : null}

          {watchlist.count === 0 ? (
            <EmptyState
              title="No coins in your watchlist yet"
              message="Tap the star next to any coin in the screener or on a coin page to track it here."
              action={
                <Button asChild size="sm" variant="outline">
                  <Link href="/">Open the screener</Link>
                </Button>
              }
            />
          ) : null}

          {watchlist.count > 0 && loading && !data ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : null}

          {error && !data ? (
            <ErrorState message={error} onRetry={refetch} title="Watchlist data unavailable" />
          ) : null}

          {coins.length > 0 ? (
            <div className="divide-y divide-border/60">
              {coins.map((entry) => {
                const coin = entry.coin;
                return (
                  <div key={coin.id} className="flex items-center gap-2 py-2">
                    {coin.image ? (
                      <img src={coin.image} alt="" className="h-6 w-6 rounded-full bg-muted" />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/coins/${coin.id}`}
                        className="block truncate text-xs font-medium hover:underline"
                      >
                        {coin.name}
                      </Link>
                      <p className="text-[10px] uppercase text-muted-foreground">{coin.symbol}</p>
                    </div>
                    <div className="hidden text-right sm:block">
                      <p className="font-mono text-xs tabular-nums">{formatUsd(coin.price)}</p>
                      <p className="text-[10px] text-muted-foreground">
                        vol {formatCompactUsd(coin.volume24h)}
                      </p>
                    </div>
                    <div className="w-16 text-right">
                      <p className={cn('font-mono text-xs tabular-nums', toneClass(changeTone(coin.change24h)))}>
                        {formatPercent(coin.change24h)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatPercent(coin.change7d)} 7d
                      </p>
                    </div>
                    <div className="w-16">
                      <ScoreBadge score={entry.score} />
                    </div>
                    <WatchlistButton
                      active={watchlist.has(coin.id)}
                      onToggle={() => watchlist.remove(coin.id)}
                      label={`${coin.name} (${coin.symbol.toUpperCase()})`}
                    />
                  </div>
                );
              })}
            </div>
          ) : null}

          {watchlist.count > 0 && !loading && data && coins.length === 0 ? (
            <EmptyState
              title="Watched coins are outside the top 250"
              message="A watched coin is no longer in the screened universe, so live data for it is not available. Remove it to tidy the list."
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
