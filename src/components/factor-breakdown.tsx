'use client';

import { cn } from '@/lib/utils';
import type { Factor } from '@/lib/types';

function barClass(score: number | null): string {
  if (score === null) return 'bg-muted-foreground/30';
  if (score >= 70) return 'bg-bull';
  if (score >= 50) return 'bg-emerald-400/80';
  if (score >= 35) return 'bg-warn';
  return 'bg-bear';
}

export function FactorBars({ factors, showExplanations = true }: { factors: Factor[]; showExplanations?: boolean }) {
  return (
    <div className="space-y-2.5">
      {factors.map((factor) => (
        <div key={factor.key}>
          <div className="flex items-baseline justify-between gap-2 text-[11px]">
            <span className="font-medium text-foreground/90">{factor.label}</span>
            <span className="font-mono tabular-nums text-muted-foreground">
              {factor.available && factor.score !== null
                ? factor.score.toFixed(1)
                : 'unavailable'}{' '}
              · weight {Math.round(factor.weight * 100)}%
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn('h-full rounded-full transition-all', barClass(factor.score))}
              style={{
                width: `${factor.available && factor.score !== null ? Math.max(1.5, factor.score) : 0}%`,
              }}
            />
          </div>
          {showExplanations ? (
            <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
              {factor.explanation}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}
