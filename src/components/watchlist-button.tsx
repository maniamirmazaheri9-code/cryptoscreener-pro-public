'use client';

import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

export function WatchlistButton({
  active,
  onToggle,
  label,
  className,
}: {
  active: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
      aria-pressed={active}
      aria-label={active ? `Remove ${label} from watchlist` : `Add ${label} to watchlist`}
      title={active ? 'Remove from watchlist' : 'Add to watchlist'}
      className={cn(
        'inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent transition-colors hover:border-border hover:bg-accent',
        active ? 'text-warn' : 'text-muted-foreground',
        className,
      )}
    >
      <Star className={cn('h-4 w-4', active && 'fill-current')} />
    </button>
  );
}
