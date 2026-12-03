'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PREFERENCES, type Preferences } from '@/lib/types';
import { mergePreferences, normalizePreferences, PREFERENCES_STORAGE_KEY } from '@/lib/watchlist';
import { useAuth } from '@/hooks/use-auth';

export interface UsePreferencesResult {
  preferences: Preferences;
  ready: boolean;
  storage: 'local' | 'database';
  update: (patch: Partial<Preferences>) => void;
  reset: () => void;
}

/**
 * Preferences persist in `localStorage` for guests and are mirrored to the
 * database for signed-in users. Server values win on first load, local values
 * win afterwards.
 */
export function usePreferences(): UsePreferencesResult {
  const { status } = useAuth();
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [ready, setReady] = useState(false);
  const [serverLoaded, setServerLoaded] = useState(false);
  const pulledRef = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (raw) setPreferences(normalizePreferences(JSON.parse(raw)));
    } catch {
      setPreferences(DEFAULT_PREFERENCES);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || status !== 'authenticated' || pulledRef.current) return;
    pulledRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch('/api/user/preferences', {
          headers: { accept: 'application/json' },
        });
        if (response.ok) {
          const payload = (await response.json()) as { data?: { preferences?: unknown } };
          if (!cancelled && payload?.data?.preferences) {
            setPreferences(normalizePreferences(payload.data.preferences));
          }
        }
      } catch {
        // Keep local preferences.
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
      window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // ignore
    }

    if (status !== 'authenticated' || !serverLoaded) return;

    const timer = setTimeout(() => {
      void fetch('/api/user/preferences', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ preferences }),
      }).catch(() => undefined);
    }, 700);

    return () => clearTimeout(timer);
  }, [preferences, ready, status, serverLoaded]);

  const update = useCallback((patch: Partial<Preferences>) => {
    setPreferences((previous) => mergePreferences(previous, patch));
  }, []);

  const reset = useCallback(() => {
    setPreferences({ ...DEFAULT_PREFERENCES });
  }, []);

  return {
    preferences,
    ready,
    storage: status === 'authenticated' ? 'database' : 'local',
    update,
    reset,
  };
}
