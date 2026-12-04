'use client';

import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { usePreferences } from '@/hooks/use-preferences';
import { useAuth } from '@/hooks/use-auth';
import { useWatchlist } from '@/hooks/use-watchlist';
import { BUILT_IN_STRATEGIES, STRATEGY_IDS } from '@/lib/strategies';
import { FACTOR_LABELS } from '@/lib/scoring';
import { DEFAULT_PREFERENCES, type FactorKey, type StrategyId } from '@/lib/types';
import { cn } from '@/lib/utils';

const WEIGHT_KEYS: FactorKey[] = [
  'momentum',
  'relativeVolume',
  'trend',
  'relativeStrength',
  'liquidity',
  'volatility',
];

const STRATEGY_OPTIONS: { id: StrategyId; name: string; description: string; version: string }[] = [
  ...STRATEGY_IDS.filter((id): id is Exclude<StrategyId, 'custom'> => id !== 'custom').map((id) => ({
    id,
    name: BUILT_IN_STRATEGIES[id].name,
    description: BUILT_IN_STRATEGIES[id].description,
    version: BUILT_IN_STRATEGIES[id].version,
  })),
  {
    id: 'custom',
    name: 'Custom Weights',
    description:
      'Use your own weights below. Only the six verified factor scores are reweighted — no extra data enters the model.',
    version: '1.0.0',
  },
];

export function SettingsClient() {
  const { preferences, update, reset, storage, ready } = usePreferences();
  const { status, user, googleEnabled, devLoginEnabled, coinglassEnabled } = useAuth();
  const watchlist = useWatchlist();

  const weightTotal = WEIGHT_KEYS.reduce((sum, key) => sum + preferences.customWeights[key], 0);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>Strategy</CardTitle>
              <CardDescription>
                The active strategy reweights the same six factor scores on every refresh.
              </CardDescription>
            </div>
            <Badge variant="outline" className="font-normal">
              {storage === 'database' ? 'Saved to account' : 'Saved in this browser'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="strategy-select">Active strategy</Label>
              <Select
                value={preferences.strategyId}
                onValueChange={(value) => update({ strategyId: value as StrategyId })}
              >
                <SelectTrigger id="strategy-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STRATEGY_OPTIONS.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.name} v{option.version}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="count-range">
                Picks per refresh: <span className="font-mono">{preferences.selectCount}</span>
              </Label>
              <input
                id="count-range"
                type="range"
                min={10}
                max={20}
                step={1}
                value={preferences.selectCount}
                onChange={(event) => update({ selectCount: Number(event.target.value) })}
                className="w-full accent-primary"
              />
              <p className="text-[10px] text-muted-foreground">Allowed range 10–20, default 15.</p>
            </div>
          </div>

          <p className="rounded-lg border border-border bg-muted/30 p-2 text-[10px] leading-relaxed text-muted-foreground">
            {STRATEGY_OPTIONS.find((option) => option.id === preferences.strategyId)?.description}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>Factor weights</CardTitle>
              <CardDescription>
                Used by the Custom strategy (and as an override for Balanced). Weights are
                re-normalised over the factors that have data.
              </CardDescription>
            </div>
            <Badge variant={weightTotal === 0 ? 'bear' : 'outline'} className="font-normal">
              total {weightTotal}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {WEIGHT_KEYS.map((key) => (
            <div key={key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium">{FACTOR_LABELS[key]}</span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {preferences.customWeights[key]}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={preferences.customWeights[key]}
                onChange={(event) =>
                  update({
                    customWeights: {
                      ...preferences.customWeights,
                      [key]: Number(event.target.value),
                    },
                  })
                }
                className="w-full accent-primary"
                aria-label={`${FACTOR_LABELS[key]} weight`}
              />
            </div>
          ))}

          {weightTotal === 0 ? (
            <p className="text-[10px] text-bear">
              All weights are zero, so no strategy score can be computed. Raise at least one weight.
            </p>
          ) : null}

          <Button
            size="sm"
            variant="outline"
            onClick={() => update({ customWeights: { ...DEFAULT_PREFERENCES.customWeights } })}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset weights to methodology defaults
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Thresholds &amp; display</CardTitle>
          <CardDescription>
            Applied to the screener table and to the strategy&apos;s own filters.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="min-score">
                Minimum score filter: <span className="font-mono">{preferences.minScore}</span>
              </Label>
              <input
                id="min-score"
                type="range"
                min={0}
                max={90}
                step={5}
                value={preferences.minScore}
                onChange={(event) => update({ minScore: Number(event.target.value) })}
                className="w-full accent-primary"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="min-volume">Minimum 24h volume</Label>
              <Select
                value={String(preferences.minVolumeUsd)}
                onValueChange={(value) => update({ minVolumeUsd: Number(value) })}
              >
                <SelectTrigger id="min-volume">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[0, 1_000_000, 10_000_000, 100_000_000].map((value) => (
                    <SelectItem key={value} value={String(value)}>
                      {value === 0 ? 'Any volume' : `≥ $${value / 1_000_000}M`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="page-size">Rows per page</Label>
              <Select
                value={String(preferences.pageSize)}
                onValueChange={(value) =>
                  update({ pageSize: Number(value) as typeof preferences.pageSize })
                }
              >
                <SelectTrigger id="page-size">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[10, 25, 50, 100].map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="sort-order">Default sort</Label>
              <Select
                value={`${preferences.sortKey}:${preferences.sortOrder}`}
                onValueChange={(value) => {
                  const [sortKey, sortOrder] = value.split(':');
                  update({
                    sortKey,
                    sortOrder: sortOrder === 'asc' ? 'asc' : 'desc',
                  });
                }}
              >
                <SelectTrigger id="sort-order">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="score:desc">Score (high → low)</SelectItem>
                  <SelectItem value="change24h:desc">24h change (high → low)</SelectItem>
                  <SelectItem value="change7d:desc">7d change (high → low)</SelectItem>
                  <SelectItem value="volume24h:desc">Volume (high → low)</SelectItem>
                  <SelectItem value="marketCap:desc">Market cap (high → low)</SelectItem>
                  <SelectItem value="rank:asc">Market-cap rank (1 → 250)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border p-2">
            <div>
              <Label htmlFor="ai-toggle-settings">Enable AI analysis by default</Label>
              <p className="text-[10px] text-muted-foreground">
                Off by default. When on, a coin page may request one server-side analysis (cached 10
                minutes). Without an LLM key the deterministic summary is shown instead.
              </p>
            </div>
            <Switch
              id="ai-toggle-settings"
              checked={preferences.aiEnabled}
              onCheckedChange={(checked) => update({ aiEnabled: checked })}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Account &amp; storage</CardTitle>
          <CardDescription>Guest mode is fully functional; signing in adds sync.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          <div className="flex items-center justify-between rounded-lg border border-border p-2">
            <span className="text-muted-foreground">Status</span>
            <span className="font-medium">
              {status === 'authenticated'
                ? (user?.email ?? 'Signed in')
                : status === 'loading'
                  ? 'Checking…'
                  : 'Guest'}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border p-2">
            <span className="text-muted-foreground">Watchlist</span>
            <span className="font-medium">
              {watchlist.count} coins ·{' '}
              {status === 'authenticated' ? 'database' : 'this browser'}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border p-2">
            <span className="text-muted-foreground">Google sign-in</span>
            <span className={cn('font-medium', googleEnabled ? 'text-bull' : 'text-muted-foreground')}>
              {googleEnabled ? 'Configured' : 'Not configured on this deployment'}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border p-2">
            <span className="text-muted-foreground">Development sign-in</span>
            <span
              className={cn('font-medium', devLoginEnabled ? 'text-warn' : 'text-muted-foreground')}
            >
              {devLoginEnabled ? 'Enabled (email only, no password)' : 'Off'}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border p-2">
            <span className="text-muted-foreground">CoinGlass net flow &amp; heatmap</span>
            <span
              className={cn('font-medium', coinglassEnabled ? 'text-bull' : 'text-muted-foreground')}
            >
              {coinglassEnabled ? 'Configured' : 'Not configured (Binance public data)'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild size="sm" variant="outline">
              <Link href="/login">{status === 'authenticated' ? 'Account page' : 'Sign in'}</Link>
            </Button>
            <Button size="sm" variant="outline" onClick={reset}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset all preferences
            </Button>
            {!ready ? <span className="text-[10px] text-muted-foreground">Loading…</span> : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
