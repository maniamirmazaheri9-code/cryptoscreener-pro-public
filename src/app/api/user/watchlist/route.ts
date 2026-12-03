import { z } from 'zod';
import {
  addWatchlistItems,
  listWatchlist,
  removeWatchlistItem,
  type DbWatchlistItem,
} from '@/lib/db';
import { buildApiMeta, errorResponse, jsonError, jsonOk, staticCacheMeta } from '@/lib/api-helpers';
import { getSessionUser } from '@/lib/auth';
import {
  watchlistDataSchema,
  watchlistEntrySchema,
  type WatchlistEntry,
  type WatchlistResponse,
} from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const bodySchema = z.object({
  action: z.enum(['add', 'remove', 'toggle', 'merge', 'sync']),
  coinId: z.string().min(1).max(160).optional(),
  symbol: z.string().max(40).nullish(),
  name: z.string().max(160).nullish(),
  items: z.array(watchlistEntrySchema).max(400).optional(),
});

function toEntries(items: DbWatchlistItem[]): WatchlistEntry[] {
  return items.map((item) => ({
    coinId: item.coinId,
    symbol: item.symbol,
    name: item.name,
    addedAt: new Date(item.createdAt).toISOString(),
  }));
}

function meta() {
  return buildApiMeta({ cache: staticCacheMeta('database:watchlist'), provider: 'prisma' });
}

function databaseUnavailable() {
  return jsonError(
    'The database is unavailable on this deployment, so the watchlist stays in this browser only.',
    503,
    'database_unavailable',
  );
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user?.email) return jsonError('Sign in to use the server-side watchlist.', 401, 'unauthenticated');

    const items = await listWatchlist(user.email);
    if (items === null) return databaseUnavailable();

    const payload: WatchlistResponse = {
      data: { items: toEntries(items), storage: 'database' },
    };
    return jsonOk(payload.data, meta(), watchlistDataSchema);
  } catch (error) {
    return errorResponse(error, 'The watchlist could not be loaded.');
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user?.email) return jsonError('Sign in to use the server-side watchlist.', 401, 'unauthenticated');

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid watchlist request.', 400, 'invalid_body', parsed.error.flatten());
    }

    const { action, coinId, symbol, name, items } = parsed.data;
    const current = (await listWatchlist(user.email)) ?? null;
    if (current === null) return databaseUnavailable();

    let next: DbWatchlistItem[] | null = current;

    if (action === 'sync' || action === 'merge') {
      const desired =
        action === 'merge'
          ? Array.from(
              new Map(
                [...(items ?? []), ...toEntries(current)].map((entry) => [entry.coinId, entry]),
              ).values(),
            )
          : (items ?? []);

      const currentIds = new Set(current.map((item) => item.coinId));
      const desiredIds = new Set(desired.map((item) => item.coinId));

      for (const item of current) {
        if (!desiredIds.has(item.coinId)) {
          next = await removeWatchlistItem(user.email, item.coinId);
        }
      }

      const toAdd = desired.filter((item) => !currentIds.has(item.coinId));
      if (toAdd.length > 0) {
        next = await addWatchlistItems(
          user.email,
          toAdd.map((item) => ({ coinId: item.coinId, symbol: item.symbol, name: item.name })),
        );
      }
    } else {
      if (!coinId) return jsonError('coinId is required for this action.', 400, 'invalid_body');

      const exists = current.some((item) => item.coinId === coinId);
      const shouldRemove = action === 'remove' || (action === 'toggle' && exists);

      if (shouldRemove) {
        next = await removeWatchlistItem(user.email, coinId);
      } else if (!exists) {
        next = await addWatchlistItems(user.email, [{ coinId, symbol, name }]);
      }
    }

    if (next === null) {
      const refreshed = await listWatchlist(user.email);
      if (refreshed === null) return databaseUnavailable();
      next = refreshed;
    }

    const payload: WatchlistResponse = {
      data: { items: toEntries(next), storage: 'database' },
    };
    return jsonOk(payload.data, meta(), watchlistDataSchema);
  } catch (error) {
    return errorResponse(error, 'The watchlist could not be updated.');
  }
}
