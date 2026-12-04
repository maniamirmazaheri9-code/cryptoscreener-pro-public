'use client';

import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Scale } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useApi } from '@/hooks/use-api';
import { ErrorState, LoadingBlock, UnavailableNotice } from '@/components/states';
import { formatCompactUsd } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { NetFlowResponse, NetFlowResult, NetFlowTimeframe } from '@/lib/types';

const TIMEFRAMES: NetFlowTimeframe[] = ['1h', '4h', '24h', '7d'];

export function signedUsd(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatCompactUsd(Math.abs(value))}`;
}

function netTone(value: number): string {
  if (value > 0) return 'text-bull';
  if (value < 0) return 'text-bear';
  return 'text-muted-foreground';
}

function MiniBars({ series }: { series: NetFlowResult['series'] }) {
  if (series.length === 0) return null;
  const max = series.reduce((peak, point) => Math.max(peak, Math.abs(point.net)), 0) || 1;

  return (
    <div className="flex h-8 items-center gap-0.5">
      {series.map((point) => {
        const height = Math.max(6, (Math.abs(point.net) / max) * 100);
        return (
          <span
            key={point.t}
            className={cn(
              'w-full min-w-[2px] rounded-sm',
              point.net >= 0 ? 'bg-bull/70' : 'bg-bear/70',
            )}
            style={{ height: `${height}%` }}
            title={`${new Date(point.t).toISOString()} · ${signedUsd(point.net)}`}
          />
        );
      })}
    </div>
  );
}

export function NetFlowOverview() {
  const [timeframe, setTimeframe] = useState<NetFlowTimeframe>('24h');
  const { data, error, loading, refetch } = useApi<NetFlowResponse['data']>(
    `/api/net-flow?timeframe=${timeframe}`,
    { refreshMs: 90_000 },
  );

  const items = data?.items ?? [];
  const totals = data?.totals ?? null;
  const available = items.filter((item) => item.available);
  const usesCoinglass = available.some((item) => item.source === 'coinglass-futures');

  return (
    <Card>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Net Inflow / Outflow</CardTitle>
            <CardDescription>
              {usesCoinglass
                ? 'CoinGlass futures net flow (taker buy minus taker sell) across Binance, Bybit and OKX, per coin.'
                : 'Taker-buy versus taker-sell pressure from Binance spot candles, per coin.'}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5">
            {TIMEFRAMES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setTimeframe(option)}
                className={cn(
                  'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                  timeframe === option
                    ? 'bg-card text-foreground shadow'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {loading && !data ? <LoadingBlock label="Loading net flow" /> : null}
        {error && !data ? (
          <ErrorState message={error} onRetry={refetch} title="Net flow unavailable" />
        ) : null}

        {totals ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-bull/25 bg-bull/5 p-2">
              <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                <ArrowUpRight className="h-3 w-3 text-bull" /> Inflow
              </p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-bull">
                {formatCompactUsd(totals.inflowUsd)}
              </p>
            </div>
            <div className="rounded-lg border border-bear/25 bg-bear/5 p-2">
              <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                <ArrowDownRight className="h-3 w-3 text-bear" /> Outflow
              </p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-bear">
                {formatCompactUsd(totals.outflowUsd)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-2">
              <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                <Scale className="h-3 w-3" /> Net
              </p>
              <p className={cn('mt-0.5 font-mono text-xs font-semibold', netTone(totals.netUsd))}>
                {signedUsd(totals.netUsd)}
              </p>
            </div>
          </div>
        ) : null}

        {data && available.length === 0 ? (
          <UnavailableNotice reason={items[0]?.reason ?? 'No exchange feed returned net flow data.'} />
        ) : null}

        {available.length > 0 ? (
          <div className="space-y-2">
            {available.map((item) => (
              <div key={item.pair} className="rounded-lg border border-border/70 p-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold">{item.baseSymbol}</span>
                    <Badge variant="outline" className="font-normal text-[10px]">
                      {item.exchange}
                    </Badge>
                  </div>
                  <span className={cn('font-mono text-xs font-semibold', netTone(item.netUsd))}>
                    {signedUsd(item.netUsd)}
                  </span>
                </div>
                <div className="mt-1.5">
                  <MiniBars series={item.series} />
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>in {formatCompactUsd(item.inflowUsd)}</span>
                  <span>out {formatCompactUsd(item.outflowUsd)}</span>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {items.some((item) => !item.available) ? (
          <div className="space-y-1">
            {items
              .filter((item) => !item.available)
              .slice(0, 3)
              .map((item) => (
                <p key={`${item.pair}-off`} className="text-[10px] text-muted-foreground">
                  {item.baseSymbol || 'unknown'}: {item.reason}
                </p>
              ))}
          </div>
        ) : null}

        <p className="text-[10px] leading-relaxed text-muted-foreground">
          {available[0]?.method ??
            'Net flow is derived from real Binance spot taker volume; when the exchange feed is unavailable the panel says so instead of showing a placeholder number.'}
        </p>
      </CardContent>
    </Card>
  );
}

export function NetFlowCard({ netFlow }: { netFlow: NetFlowResult }) {
  const description =
    netFlow.source === 'coinglass-futures'
      ? `CoinGlass futures taker flow (Binance, Bybit, OKX) · ${netFlow.timeframe} window`
      : `Binance spot taker flow · ${netFlow.timeframe} window`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Net Inflow / Outflow</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!netFlow.available ? (
          <UnavailableNotice reason={netFlow.reason} />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-bull/25 bg-bull/5 p-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Inflow</p>
                <p className="font-mono text-sm font-semibold text-bull">
                  {formatCompactUsd(netFlow.inflowUsd)}
                </p>
              </div>
              <div className="rounded-lg border border-bear/25 bg-bear/5 p-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Outflow</p>
                <p className="font-mono text-sm font-semibold text-bear">
                  {formatCompactUsd(netFlow.outflowUsd)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Net</p>
                <p className={cn('font-mono text-sm font-semibold', netTone(netFlow.netUsd))}>
                  {signedUsd(netFlow.netUsd)}
                </p>
              </div>
            </div>
            <MiniBars series={netFlow.series} />
            <p className="text-[10px] leading-relaxed text-muted-foreground">{netFlow.method}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
