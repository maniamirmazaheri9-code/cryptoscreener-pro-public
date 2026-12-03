import { z } from 'zod';
import { buildApiMeta, errorResponse, jsonError, jsonOk, staticCacheMeta } from '@/lib/api-helpers';
import { getSessionUser } from '@/lib/auth';
import { getDb, readPreferences, writePreferences } from '@/lib/db';
import { DEFAULT_PREFERENCES, preferencesDataSchema, type PreferencesResponse } from '@/lib/types';
import { normalizePreferences } from '@/lib/watchlist';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const bodySchema = z.object({
  preferences: z.unknown(),
});

function meta() {
  return buildApiMeta({ cache: staticCacheMeta('database:preferences'), provider: 'prisma' });
}

function databaseUnavailable() {
  return jsonError(
    'The database is unavailable on this deployment, so preferences stay in this browser only.',
    503,
    'database_unavailable',
  );
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user?.email) {
      return jsonError('Sign in to use server-side preferences.', 401, 'unauthenticated');
    }

    const db = await getDb();
    if (!db) return databaseUnavailable();

    const raw = await readPreferences(user.email);
    let preferences = { ...DEFAULT_PREFERENCES };
    if (raw) {
      try {
        preferences = normalizePreferences(JSON.parse(raw));
      } catch {
        preferences = { ...DEFAULT_PREFERENCES };
      }
    }

    const payload: PreferencesResponse = { data: { preferences, storage: 'database' } };
    return jsonOk(payload.data, meta(), preferencesDataSchema);
  } catch (error) {
    return errorResponse(error, 'Preferences could not be loaded.');
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user?.email) {
      return jsonError('Sign in to use server-side preferences.', 401, 'unauthenticated');
    }

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid preferences payload.', 400, 'invalid_body');
    }

    const preferences = normalizePreferences(parsed.data.preferences);
    const saved = await writePreferences(user.email, JSON.stringify(preferences));
    if (!saved) return databaseUnavailable();

    const payload: PreferencesResponse = { data: { preferences, storage: 'database' } };
    return jsonOk(payload.data, meta(), preferencesDataSchema);
  } catch (error) {
    return errorResponse(error, 'Preferences could not be saved.');
  }
}
