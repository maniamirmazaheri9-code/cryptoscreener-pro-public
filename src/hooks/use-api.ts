'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiMeta } from '@/lib/types';

export interface ApiState<T> {
  data: T | null;
  meta: ApiMeta | null;
  error: string | null;
  loading: boolean;
  refreshing: boolean;
}

export interface UseApiOptions {
  refreshMs?: number;
  enabled?: boolean;
}

/**
 * Small data hook: fetches `{ data, meta }` payloads, keeps the last good data
 * while refreshing, and optionally polls.
 */
export function useApi<T>(url: string | null, options: UseApiOptions = {}) {
  const { refreshMs = 0, enabled = true } = options;
  const [state, setState] = useState<ApiState<T>>({
    data: null,
    meta: null,
    error: null,
    loading: Boolean(url && enabled),
    refreshing: false,
  });
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!url) return;
      setState((prev) => ({
        ...prev,
        loading: prev.data === null,
        refreshing: prev.data !== null,
      }));

      try {
        const response = await fetch(url, {
          signal,
          headers: { accept: 'application/json' },
          cache: 'no-store',
        });
        const payload = (await response.json().catch(() => null)) as
          | { data?: T; meta?: ApiMeta; error?: { message?: string } }
          | null;

        if (!response.ok) {
          const message = payload?.error?.message ?? `Request failed with status ${response.status}`;
          setState((prev) => ({
            data: prev.data,
            meta: prev.meta,
            error: message,
            loading: false,
            refreshing: false,
          }));
          return;
        }

        setState({
          data: (payload?.data ?? null) as T | null,
          meta: payload?.meta ?? null,
          error: null,
          loading: false,
          refreshing: false,
        });
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
        setState((prev) => ({
          data: prev.data,
          meta: prev.meta,
          error: error instanceof Error ? error.message : 'Request failed',
          loading: false,
          refreshing: false,
        }));
      }
    },
    [url],
  );

  useEffect(() => {
    if (!url || !enabled) {
      setState({ data: null, meta: null, error: null, loading: false, refreshing: false });
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    void load(controller.signal);

    let timer: ReturnType<typeof setInterval> | null = null;
    if (refreshMs > 0) {
      timer = setInterval(() => {
        void load(controller.signal);
      }, refreshMs);
    }

    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [url, enabled, refreshMs, load]);

  const refetch = useCallback(() => {
    const controller = abortRef.current ?? new AbortController();
    void load(controller.signal);
  }, [load]);

  return { ...state, refetch };
}
