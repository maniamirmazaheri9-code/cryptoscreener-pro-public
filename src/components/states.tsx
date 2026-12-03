'use client';

import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatScore } from '@/lib/format';

export function ScoreBadge({
  score,
  confidence,
  size = 'default',
}: {
  score: number | null;
  confidence?: number;
  size?: 'default' | 'lg';
}) {
  const tone =
    score === null
      ? 'border-border bg-muted text-muted-foreground'
      : score >= 75
        ? 'border-bull/40 bg-bull/15 text-bull'
        : score >= 60
          ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
          : score >= 45
            ? 'border-warn/30 bg-warn/10 text-warn'
            : 'border-bear/40 bg-bear/15 text-bear';

  return (
    <div className="flex flex-col items-start gap-0.5">
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-md border font-mono font-semibold tabular-nums',
          tone,
          size === 'lg' ? 'px-3 py-1.5 text-2xl' : 'px-1.5 py-0.5 text-xs',
        )}
      >
        {formatScore(score)}
      </span>
      {confidence !== undefined ? (
        <span className="text-[10px] text-muted-foreground">conf {formatScore(confidence)}</span>
      ) : null}
    </div>
  );
}

export function LoadingBlock({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" />
      {label}…
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-bear/30 bg-bear/5 px-4 py-8 text-center">
      <AlertCircle className="h-5 w-5 text-bear" />
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-1 max-w-prose text-xs text-muted-foreground">{message}</p>
      </div>
      {onRetry ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card/40 px-4 py-10 text-center">
      <Inbox className="h-5 w-5 text-muted-foreground" />
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-1 max-w-prose text-xs text-muted-foreground">{message}</p>
      </div>
      {action}
    </div>
  );
}

export function UnavailableNotice({ reason }: { reason: string | null }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 px-3 py-6 text-center text-xs text-muted-foreground">
      <p className="font-medium text-foreground">Data unavailable</p>
      <p className="mt-1">{reason ?? 'The upstream provider did not return this data.'}</p>
    </div>
  );
}
