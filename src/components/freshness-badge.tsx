'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import type { ApiMeta } from '@/lib/types';

export function FreshnessBadge({ meta, label }: { meta: ApiMeta | null; label?: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  if (!meta) return null;

  const stale = meta.cache.stale;
  const age = Math.round(meta.cache.ageSeconds);

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
      <Badge variant={stale ? 'warn' : 'outline'} className="gap-1 font-normal">
        {stale ? <AlertTriangle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
        {stale ? 'stale' : 'fresh'} · {age}s
      </Badge>
      <span title={formatDateTime(meta.cache.fetchedAt)}>
        updated {formatRelativeTime(meta.cache.fetchedAt, now)}
      </span>
      {label ? <span className="hidden sm:inline">· {label}</span> : null}
      <span className="hidden md:inline">· ttl {meta.cache.ttlSeconds}s</span>
    </div>
  );
}

export function WarningBanner({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="rounded-lg border border-warn/30 bg-warn/10 p-3 text-xs text-warn">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <ul className="space-y-1">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
