'use client';

import { useEffect, useState } from 'react';
import type { SessionUser } from '@/lib/types';

export interface AuthState {
  status: 'loading' | 'authenticated' | 'unauthenticated';
  user: SessionUser | null;
  googleEnabled: boolean;
  databaseEnabled: boolean;
}

const INITIAL: AuthState = {
  status: 'loading',
  user: null,
  googleEnabled: false,
  databaseEnabled: false,
};

/**
 * Reads `/api/health` for feature flags and `/api/auth/session` for the user.
 * Never throws: any failure resolves to guest (unauthenticated) state.
 */
export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(INITIAL);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      let googleEnabled = false;
      let databaseEnabled = false;

      try {
        const response = await fetch('/api/health', { headers: { accept: 'application/json' } });
        if (response.ok) {
          const payload = (await response.json()) as {
            features?: { googleAuth?: boolean; database?: boolean };
          };
          googleEnabled = Boolean(payload?.features?.googleAuth);
          databaseEnabled = Boolean(payload?.features?.database);
        }
      } catch {
        // Guest mode is still fully usable.
      }

      let user: SessionUser | null = null;
      if (googleEnabled) {
        try {
          const response = await fetch('/api/auth/session', {
            headers: { accept: 'application/json' },
          });
          if (response.ok) {
            const payload = (await response.json()) as {
              user?: { name?: string | null; email?: string | null; image?: string | null };
            };
            if (payload?.user?.email) {
              user = {
                name: payload.user.name ?? null,
                email: payload.user.email,
                image: payload.user.image ?? null,
              };
            }
          }
        } catch {
          user = null;
        }
      }

      if (cancelled) return;
      setState({
        status: user ? 'authenticated' : 'unauthenticated',
        user,
        googleEnabled,
        databaseEnabled,
      });
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
