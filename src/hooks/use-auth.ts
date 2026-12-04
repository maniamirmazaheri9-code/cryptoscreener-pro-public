'use client';

import { useEffect, useState } from 'react';
import type { SessionUser } from '@/lib/types';

export interface AuthState {
  status: 'loading' | 'authenticated' | 'unauthenticated';
  user: SessionUser | null;
  googleEnabled: boolean;
  devLoginEnabled: boolean;
  /** True when any sign-in method is usable (Google OAuth or dev login). */
  authEnabled: boolean;
  databaseEnabled: boolean;
  coinglassEnabled: boolean;
}

const INITIAL: AuthState = {
  status: 'loading',
  user: null,
  googleEnabled: false,
  devLoginEnabled: false,
  authEnabled: false,
  databaseEnabled: false,
  coinglassEnabled: false,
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
      let devLoginEnabled = false;
      let databaseEnabled = false;
      let coinglassEnabled = false;

      try {
        const response = await fetch('/api/health', { headers: { accept: 'application/json' } });
        if (response.ok) {
          const payload = (await response.json()) as {
            features?: {
              googleAuth?: boolean;
              devLogin?: boolean;
              database?: boolean;
              coinglass?: boolean;
            };
          };
          googleEnabled = Boolean(payload?.features?.googleAuth);
          devLoginEnabled = Boolean(payload?.features?.devLogin);
          databaseEnabled = Boolean(payload?.features?.database);
          coinglassEnabled = Boolean(payload?.features?.coinglass);
        }
      } catch {
        // Guest mode is still fully usable.
      }

      const authEnabled = googleEnabled || devLoginEnabled;
      let user: SessionUser | null = null;

      if (authEnabled) {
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
        devLoginEnabled,
        authEnabled,
        databaseEnabled,
        coinglassEnabled,
      });
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
