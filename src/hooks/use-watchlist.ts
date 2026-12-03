'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isInWatchlist,
  mergeWatchlists,
  normalizeWatchlistEntries,
  toggleWatchlistEntry,
  WATCHLIST_STORAGE_KEY,
} from '@/lib/watchlist';
import type { WatchlistEntry } from '@/lib/types';
import { useAuth } from '@/hooks/use-auth';

export interface UseWatchlistResult {
  entries: WatchlistEntry[];
  coinIds: string[];
  count: number;
  storage: 'local' | 'database';
  ready: boolean;
  has: (coinId: string) => boolean;
  toggle: (coin: { coinId: string; symbol?: string | null; name?: string | null }) => void;
  remove: (coinId: string) => void;
  clear: () => void;
}

/**
 * Dual-mode watchlist.
 *
 * Guests: validated `localStorage`.
 * Signed in: `localStorage` stays a cache, and the list is mirrored to the
 * database through `POST /api/user/watchlist` (merged on first sign-in).
 * A database or network failure never loses the local list.
 */
export function useWatchlist(): UseWatchlistResult {
  const { status } = useAuth();
  const [entries, setEntries] = useState<WatchlistEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [serverLoaded, setServerLoaded] = useState(false);
  const pulledRef = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
      setEntries(normalizeWatchlistEntries(raw ? JSON.parse(raw) : []));
    } catch {
      setEntries([]);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || status !== 'authenticated' || pulledRef.current) return;
    pulledRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch('/api/user/watchlist', {
          headers: { accept: 'application/json' },
        });
        if (response.ok) {
          const payload = (await response.json()) as { data?: { items?: unknown } };
          const serverEntries = normalizeWatchlistEntries(payload?.data?.items);
          if (!cancelled && serverEntries.length > 0) {
            setEntries((previous) => mergeWatchlists(previous, serverEntries));
          }
        }
      } catch {
        // Offline / DB unavailable: keep the local list.
      } finally {
        if (!cancelled) setServerLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, status]);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Storage full or blocked — the in-memory list still works.
    }

    if (status !== 'authenticated' || !serverLoaded) return;

    const timer = setTimeout(() => {
      void fetch('/api/user/watchlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'sync', items: entries }),
      }).catch(() => undefined);
    }, 600);

    return () => clearTimeout(timer);
  }, [entries, ready, status, serverLoaded]);

  const toggle = useCallback(
    (coin: { coinId: string; symbol?: string | null; name?: string | null }) => {
      setEntries((previous) => toggleWatchlistEntry(previous, coin));
    },
    [],
  );

  const remove = useCallback((coinId: string) => {
    setEntries((previous) => previous.filter((entry) => entry.coinId !== coinId));
  }, []);

  const clear = useCallback(() => setEntries([]), []);

  const coinIds = useMemo(() => entries.map((entry) => entry.coinId), [entries]);

  return {
    entries,
    coinIds,
    count: entries.length,
    storage: status === 'authenticated' ? 'database' : 'local',
    ready,
    has: (coinId: string) => isInWatchlist(entries, coinId),
    toggle,
    remove,
    clear,
  };
}
