'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useApi } from '@/hooks/use-api';
import { ErrorState, LoadingBlock, UnavailableNotice } from '@/components/states';
import { formatCompactUsd, formatClock, formatNumber, formatUsd } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { WhaleTrade, WhaleTradesResponse, WhaleTradesResult } from '@/lib/types';

function sideClasses(side: 'buy' | 'sell'): string {
  return side === 'buy' ? 'text-bull' : 'text-bear';
}

export function WhaleTradesTable({
  trades,
  limit,
  emptyMessage,
}: {
  trades: WhaleTrade[];
  limit?: number;
  emptyMessage?: string;
}) {
  const rows = limit ? trades.slice(0, limit) : trades;

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-border bg-muted/30 px-3 py-4 text-center text-xs text-muted-foreground">
        {emptyMessage ?? 'No prints above the size filter in the sampled window.'}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="border-b border-border/70 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
            <th className="py-1.5 pr-2 font-medium">Side</th>
            <th className="py-1.5 pr-2 font-medium">Pair</th>
            <th className="py-1.5 pr-2 text-right font-medium">Notional</th>
            <th className="py-1.5 pr-2 text-right font-medium">Price</th>
            <th className="py-1.5 pr-2 text-right font-medium">Qty</th>
            <th className="py-1.5 text-right font-medium">Time</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((trade) => (
            <tr key={trade.id} className="border-b border-border/40 last:border-0">
              <td className={cn('py-1.5 pr-2 font-mono uppercase', sideClasses(trade.side))}>
                {trade.side}
              </td>
              <td className="py-1.5 pr-2 font-mono text-muted-foreground">{trade.pair}</td>
              <td className="py-1.5 pr-2 text-right font-mono font-semibold tabular-nums">
                {formatCompactUsd(trade.notional)}
              </td>
              <td className="py-1.5 pr-2 text-right font-mono tabular-nums">
                {formatUsd(trade.price)}
              </td>
              <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-muted-foreground">
                {formatNumber(trade.quantity, trade.quantity >= 100 ? 2 : 4)}
              </td>
              <td className="py-1.5 text-right font-mono tabular-nums text-muted-foreground">
                {formatClock(trade.timestamp)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WhaleTradesOverview() {
  const { data, error, loading, refetch } = useApi<WhaleTradesResponse['data']>(
    '/api/whale-trades',
    { refreshMs: 90_000 },
  );

  const trades = data?.trades ?? [];
  const unavailable = (data?.symbols ?? []).filter((symbol) => !symbol.available);

  return (
    <Card>
      <CardHeader className="gap-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Recent Whale Trades</CardTitle>
            <CardDescription>
              Largest recent aggregated prints on Binance spot for the six biggest coins.
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-normal">
            {trades.length} prints
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading && !data ? <LoadingBlock label="Loading whale trades" /> : null}
        {error && !data ? (
          <ErrorState message={error} onRetry={refetch} title="Whale trades unavailable" />
        ) : null}

        {data ? <WhaleTradesTable trades={trades} limit={12} /> : null}

        {unavailable.length > 0 ? (
          <p className="text-[10px] text-muted-foreground">
            Not covered: {unavailable.map((symbol) => symbol.baseSymbol).join(', ')} —{' '}
            {unavailable[0]?.reason}
          </p>
        ) : null}

        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Every row is a real aggregated trade from the exchange public API, filtered by notional
          size. When fewer than five prints clear the filter, the largest prints in the sampled
          window are shown and labelled as such.
        </p>
      </CardContent>
    </Card>
  );
}

export function WhaleTradesCard({ whaleTrades }: { whaleTrades: WhaleTradesResult }) {
  return (
    <Card>
      <CardHeader className="gap-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Whale Trades</CardTitle>
            <CardDescription>
              {whaleTrades.exchange} · {whaleTrades.pair || 'no pair'} ·{' '}
              {whaleTrades.thresholdAdjusted ? 'largest prints' : 'size filtered'}
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-normal">
            ≥ {formatCompactUsd(whaleTrades.thresholdUsd)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {!whaleTrades.available ? (
          <UnavailableNotice reason={whaleTrades.reason} />
        ) : (
          <>
            <WhaleTradesTable trades={whaleTrades.trades} limit={15} />
            <p className="text-[10px] text-muted-foreground">
              Sampled window: {whaleTrades.windowSeconds}s of aggregated trades
              {whaleTrades.reason ? ` · ${whaleTrades.reason}` : ''}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
