'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Search, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, ScoreBadge } from '@/components/states';
import { FreshnessBadge, WarningBanner } from '@/components/freshness-badge';
import { WatchlistButton } from '@/components/watchlist-button';
import { useApi } from '@/hooks/use-api';
import {
  changeTone,
  formatCompactUsd,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUsd,
  toneClass,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ChangeFilter, CoinsResponse, Preferences } from '@/lib/types';

const SORT_KEYS = [
  'score',
  'rank',
  'price',
  'change1h',
  'change24h',
  'change7d',
  'change30d',
  'volume24h',
  'marketCap',
  'name',
  'symbol',
] as const;

type SortKey = (typeof SORT_KEYS)[number];

function isSortKey(value: string): value is SortKey {
  return (SORT_KEYS as readonly string[]).includes(value);
}

const CHANGE_OPTIONS: { value: ChangeFilter; label: string }[] = [
  { value: 'all', label: 'All coins' },
  { value: 'gainers', label: '24h gainers' },
  { value: 'losers', label: '24h losers' },
  { value: 'up-7d', label: 'Up over 7d' },
  { value: 'down-7d', label: 'Down over 7d' },
];

interface WatchlistControls {
  has: (coinId: string) => boolean;
  toggle: (coin: { coinId: string; symbol?: string | null; name?: string | null }) => void;
  coinIds: string[];
}

export function ScreenerTable({
  preferences,
  onUpdate,
  watchlist,
}: {
  preferences: Preferences;
  onUpdate: (patch: Partial<Preferences>) => void;
  watchlist: WatchlistControls;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [changeFilter, setChangeFilter] = useState<ChangeFilter>('all');
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [page, setPage] = useState(1);

  const sortKey: SortKey = isSortKey(preferences.sortKey) ? preferences.sortKey : 'score';
  const sortOrder = preferences.sortOrder;

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 320);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [
    search,
    changeFilter,
    watchlistOnly,
    preferences.minScore,
    preferences.minVolumeUsd,
    preferences.pageSize,
    sortKey,
    sortOrder,
  ]);

  const url = useMemo(() => {
    if (watchlistOnly && watchlist.coinIds.length === 0) return null;
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    params.set('sort', sortKey);
    params.set('order', sortOrder);
    params.set('page', String(page));
    params.set('pageSize', String(preferences.pageSize));
    if (preferences.minScore > 0) params.set('minScore', String(preferences.minScore));
    if (preferences.minVolumeUsd > 0) params.set('minVolumeUsd', String(preferences.minVolumeUsd));
    if (changeFilter !== 'all') params.set('change', changeFilter);
    if (watchlistOnly) params.set('ids', watchlist.coinIds.join(','));
    return `/api/coins?${params.toString()}`;
  }, [search, sortKey, sortOrder, page, preferences, changeFilter, watchlistOnly, watchlist.coinIds]);

  const { data, meta, error, loading, refreshing, refetch } = useApi<CoinsResponse['data']>(url, {
    refreshMs: 60_000,
    enabled: url !== null,
  });

  const coins = data?.coins ?? [];
  const totalPages = data?.totalPages ?? 1;

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      onUpdate({ sortOrder: sortOrder === 'desc' ? 'asc' : 'desc' });
    } else {
      onUpdate({ sortKey: key, sortOrder: key === 'rank' || key === 'name' || key === 'symbol' ? 'asc' : 'desc' });
    }
  }

  const sortIndicator = (key: SortKey) =>
    key === sortKey ? (sortOrder === 'desc' ? ' ▼' : ' ▲') : '';

  return (
    <Card id="screener">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Screener</CardTitle>
            <CardDescription>
              Top {data?.total ?? 250} coins by market cap, scored 0–100 on six verified factors.
            </CardDescription>
          </div>
          <div className="flex flex-col items-end gap-1">
            <FreshnessBadge meta={meta} label={`${coins.length} shown`} />
            <Button
              size="sm"
              variant="outline"
              onClick={() => refetch()}
              disabled={loading || refreshing}
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search name, symbol or CoinGecko id"
                className="pl-8"
                aria-label="Search coins"
              />
            </div>

            <Select
              value={changeFilter}
              onValueChange={(value) => setChangeFilter(value as ChangeFilter)}
            >
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Filter" />
              </SelectTrigger>
              <SelectContent>
                {CHANGE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={String(preferences.minScore)}
              onValueChange={(value) => onUpdate({ minScore: Number(value) })}
            >
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Min score" />
              </SelectTrigger>
              <SelectContent>
                {[0, 40, 50, 60, 70].map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {value === 0 ? 'Any score' : `Score ≥ ${value}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={String(preferences.minVolumeUsd)}
              onValueChange={(value) => onUpdate({ minVolumeUsd: Number(value) })}
            >
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Min volume" />
              </SelectTrigger>
              <SelectContent>
                {[
                  { value: 0, label: 'Any volume' },
                  { value: 1_000_000, label: '≥ $1M volume' },
                  { value: 10_000_000, label: '≥ $10M volume' },
                  { value: 100_000_000, label: '≥ $100M volume' },
                ].map((option) => (
                  <SelectItem key={option.value} value={String(option.value)}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              size="sm"
              variant={watchlistOnly ? 'default' : 'outline'}
              onClick={() => setWatchlistOnly((previous) => !previous)}
            >
              <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
              Watchlist only
            </Button>
          </div>
        </div>

        {meta ? <WarningBanner warnings={meta.warnings} /> : null}
      </CardHeader>

      <CardContent className="space-y-3">
        {error && !data ? (
          <ErrorState message={error} onRetry={refetch} title="Screener data unavailable" />
        ) : null}

        {loading && !data ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        ) : null}

        {!loading && data && coins.length === 0 ? (
          <EmptyState
            title={
              watchlistOnly ? 'No watched coins match these filters' : 'No coins match these filters'
            }
            message={
              watchlistOnly
                ? 'Add coins to your watchlist, or clear the score and volume filters.'
                : 'Try a different search, or relax the score and volume filters.'
            }
          />
        ) : null}

        {coins.length > 0 ? (
          <Table className="min-w-[1500px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-8 cursor-pointer select-none" onClick={() => toggleSort('rank')}>
                  #{sortIndicator('rank')}
                </TableHead>
                <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('name')}>
                  Coin{sortIndicator('name')}
                </TableHead>
                <TableHead
                  className="cursor-pointer select-none text-right"
                  onClick={() => toggleSort('price')}
                >
                  Price{sortIndicator('price')}
                </TableHead>
                <TableHead
                  className="hidden cursor-pointer select-none text-right sm:table-cell"
                  onClick={() => toggleSort('change1h')}
                >
                  1h{sortIndicator('change1h')}
                </TableHead>
                <TableHead
                  className="cursor-pointer select-none text-right"
                  onClick={() => toggleSort('change24h')}
                >
                  24h{sortIndicator('change24h')}
                </TableHead>
                <TableHead className="hidden text-right md:table-cell">24h Δ</TableHead>
                <TableHead
                  className="cursor-pointer select-none text-right"
                  onClick={() => toggleSort('change7d')}
                >
                  7d{sortIndicator('change7d')}
                </TableHead>
                <TableHead
                  className="hidden cursor-pointer select-none text-right lg:table-cell"
                  onClick={() => toggleSort('change30d')}
                >
                  30d{sortIndicator('change30d')}
                </TableHead>
                <TableHead
                  className="hidden cursor-pointer select-none text-right md:table-cell"
                  onClick={() => toggleSort('volume24h')}
                >
                  Volume{sortIndicator('volume24h')}
                </TableHead>
                <TableHead
                  className="cursor-pointer select-none text-right"
                  onClick={() => toggleSort('marketCap')}
                >
                  Mkt cap{sortIndicator('marketCap')}
                </TableHead>
                <TableHead className="hidden text-right lg:table-cell">FDV</TableHead>
                <TableHead className="hidden text-right md:table-cell">High 24h</TableHead>
                <TableHead className="hidden text-right md:table-cell">Low 24h</TableHead>
                <TableHead className="hidden text-right xl:table-cell">Circulating</TableHead>
                <TableHead className="hidden text-right xl:table-cell">Total supply</TableHead>
                <TableHead className="hidden text-right xl:table-cell">Max supply</TableHead>
                <TableHead className="hidden text-right xl:table-cell">ATH</TableHead>
                <TableHead className="hidden text-right xl:table-cell">ATL</TableHead>
                <TableHead className="hidden text-right xl:table-cell">Updated</TableHead>
                <TableHead
                  className="cursor-pointer select-none text-right"
                  onClick={() => toggleSort('score')}
                >
                  Score{sortIndicator('score')}
                </TableHead>
                <TableHead className="w-8 text-center">★</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {coins.map((entry) => {
                const coin = entry.coin;
                return (
                  <TableRow key={coin.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {coin.marketCapRank ?? '—'}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/coins/${coin.id}`}
                        className="flex items-center gap-2 hover:underline"
                      >
                        {coin.image ? (
                          <img
                            src={coin.image}
                            alt=""
                            className="h-5 w-5 rounded-full bg-muted"
                            loading="lazy"
                          />
                        ) : (
                          <span className="h-5 w-5 rounded-full bg-muted" />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium">{coin.name}</span>
                          <span className="block text-[10px] uppercase text-muted-foreground">
                            {coin.symbol}
                            {coin.id === 'bitcoin' ? ' · benchmark' : ''}
                          </span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {formatUsd(coin.price)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'hidden text-right font-mono text-xs tabular-nums sm:table-cell',
                        toneClass(changeTone(coin.change1h)),
                      )}
                    >
                      {formatPercent(coin.change1h)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right font-mono text-xs tabular-nums',
                        toneClass(changeTone(coin.change24h)),
                      )}
                    >
                      {formatPercent(coin.change24h)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground md:table-cell">
                      {formatUsd(coin.priceChange24h)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right font-mono text-xs tabular-nums',
                        toneClass(changeTone(coin.change7d)),
                      )}
                    >
                      {formatPercent(coin.change7d)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'hidden text-right font-mono text-xs tabular-nums lg:table-cell',
                        toneClass(changeTone(coin.change30d)),
                      )}
                    >
                      {formatPercent(coin.change30d)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground md:table-cell">
                      {formatCompactUsd(coin.volume24h)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {formatCompactUsd(coin.marketCap)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground lg:table-cell">
                      {formatCompactUsd(coin.fullyDilutedValuation)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground md:table-cell">
                      {formatUsd(coin.high24h)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground md:table-cell">
                      {formatUsd(coin.low24h)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground xl:table-cell">
                      {formatNumber(coin.circulatingSupply, 0)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground xl:table-cell">
                      {formatNumber(coin.totalSupply, 0)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground xl:table-cell">
                      {formatNumber(coin.maxSupply, 0)}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground xl:table-cell">
                      <span>{formatUsd(coin.ath)}</span>
                      <span className="block text-[10px]">{formatPercent(coin.athChangePercentage)}</span>
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs tabular-nums text-muted-foreground xl:table-cell">
                      <span>{formatUsd(coin.atl)}</span>
                      <span className="block text-[10px]">{formatPercent(coin.atlChangePercentage)}</span>
                    </TableCell>
                    <TableCell className="hidden text-right text-[10px] text-muted-foreground xl:table-cell">
                      {formatRelativeTime(coin.lastUpdated)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {entry.warnings.length > 0 ? (
                          <span title={entry.warnings.join(' · ')}>
                            <AlertTriangle className="h-3.5 w-3.5 text-warn" />
                          </span>
                        ) : null}
                        <Link href={`/coins/${coin.id}`}>
                          <ScoreBadge score={entry.score} />
                        </Link>
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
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
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : null}

        {data ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground">
                Page {data.page} of {totalPages} · {data.total} coins
              </span>
              <Select
                value={String(preferences.pageSize)}
                onValueChange={(value) =>
                  onUpdate({ pageSize: Number(value) as Preferences['pageSize'] })
                }
              >
                <SelectTrigger className="h-7 w-[92px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[10, 25, 50, 100].map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size} / page
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPage((previous) => Math.max(1, previous - 1))}
                disabled={page <= 1}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPage((previous) => Math.min(totalPages, previous + 1))}
                disabled={page >= totalPages}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        ) : null}

        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Score = weighted blend of momentum, relative volume, trend, relative strength versus
          Bitcoin, liquidity and a volatility penalty. Missing factors are excluded and the remaining
          weights re-normalised — never replaced with zero. Warnings are shown per coin.
        </p>
      </CardContent>
    </Card>
  );
}
