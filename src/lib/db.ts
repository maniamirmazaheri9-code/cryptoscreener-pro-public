import path from 'node:path';
import { createRequire } from 'node:module';

/**
 * Optional database access.
 *
 * The Prisma client is loaded through a Node `require` (never statically
 * imported) so that:
 *   - an un-generated or unavailable client cannot break the build, and
 *   - every database feature degrades to guest mode instead of crashing.
 *
 * `prisma generate` runs from the package `postinstall` hook; the Docker image
 * applies migrations on boot.
 */

export interface DbUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

export interface DbWatchlistItem {
  id: string;
  userId: string;
  coinId: string;
  symbol: string | null;
  name: string | null;
  createdAt: Date;
}

export interface DbPreferences {
  id: string;
  userId: string;
  data: string;
  updatedAt: Date;
}

interface UserDelegate {
  upsert(args: unknown): Promise<DbUser>;
  findUnique(args: unknown): Promise<DbUser | null>;
  update(args: unknown): Promise<DbUser>;
}

interface WatchlistDelegate {
  findMany(args: unknown): Promise<DbWatchlistItem[]>;
  createMany(args: unknown): Promise<{ count: number }>;
  deleteMany(args: unknown): Promise<{ count: number }>;
  count(args: unknown): Promise<number>;
}

interface PreferencesDelegate {
  findUnique(args: unknown): Promise<DbPreferences | null>;
  upsert(args: unknown): Promise<DbPreferences>;
}

export interface DatabaseClient {
  user: UserDelegate;
  watchlistItem: WatchlistDelegate;
  preferences: PreferencesDelegate;
}

const globalForDb = globalThis as unknown as {
  __cspDbPromise?: Promise<DatabaseClient | null>;
};

async function createClient(): Promise<DatabaseClient | null> {
  try {
    const requireFromApp = createRequire(path.join(process.cwd(), 'index.js'));
    const mod = requireFromApp('@prisma/client') as {
      PrismaClient?: new (options?: unknown) => unknown;
    };
    if (!mod?.PrismaClient) return null;

    if (!process.env.DATABASE_URL) {
      process.env.DATABASE_URL = 'file:./dev.db';
    }

    const client = new mod.PrismaClient({ log: [] });
    return client as DatabaseClient;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn(
      '[db] Database is unavailable — guest mode only. ' +
        (error instanceof Error ? error.message : 'Unknown Prisma error'),
    );
    return null;
  }
}

export async function getDb(): Promise<DatabaseClient | null> {
  if (!globalForDb.__cspDbPromise) {
    globalForDb.__cspDbPromise = createClient();
  }
  return globalForDb.__cspDbPromise;
}

/** Upserts the signed-in user keyed by email. Returns `null` in guest mode. */
export async function upsertUser(profile: {
  email: string;
  name?: string | null;
  image?: string | null;
}): Promise<DbUser | null> {
  const db = await getDb();
  if (!db) return null;
  try {
    return await db.user.upsert({
      where: { email: profile.email },
      update: { name: profile.name ?? undefined, image: profile.image ?? undefined },
      create: { email: profile.email, name: profile.name ?? null, image: profile.image ?? null },
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[db] upsertUser failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

export async function getOrCreateUser(email: string): Promise<DbUser | null> {
  const db = await getDb();
  if (!db) return null;
  try {
    return await db.user.upsert({
      where: { email },
      update: {},
      create: { email },
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[db] getOrCreateUser failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

export async function listWatchlist(email: string): Promise<DbWatchlistItem[] | null> {
  const db = await getDb();
  if (!db) return null;
  const user = await getOrCreateUser(email);
  if (!user) return null;
  try {
    return await db.watchlistItem.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[db] listWatchlist failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

export async function addWatchlistItems(
  email: string,
  items: { coinId: string; symbol?: string | null; name?: string | null }[],
): Promise<DbWatchlistItem[] | null> {
  const db = await getDb();
  if (!db) return null;
  const user = await getOrCreateUser(email);
  if (!user) return null;
  try {
    if (items.length > 0) {
      await db.watchlistItem.createMany({
        data: items.map((item) => ({
          userId: user.id,
          coinId: item.coinId,
          symbol: item.symbol ?? null,
          name: item.name ?? null,
        })),
        skipDuplicates: true,
      });
    }
    return await db.watchlistItem.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[db] addWatchlistItems failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

export async function removeWatchlistItem(
  email: string,
  coinId: string,
): Promise<DbWatchlistItem[] | null> {
  const db = await getDb();
  if (!db) return null;
  const user = await getOrCreateUser(email);
  if (!user) return null;
  try {
    await db.watchlistItem.deleteMany({ where: { userId: user.id, coinId } });
    return await db.watchlistItem.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[db] removeWatchlistItem failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

export async function readPreferences(email: string): Promise<string | null> {
  const db = await getDb();
  if (!db) return null;
  const user = await getOrCreateUser(email);
  if (!user) return null;
  try {
    const row = await db.preferences.findUnique({ where: { userId: user.id } });
    return row?.data ?? null;
  } catch {
    return null;
  }
}

export async function writePreferences(email: string, data: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const user = await getOrCreateUser(email);
  if (!user) return false;
  try {
    await db.preferences.upsert({
      where: { userId: user.id },
      update: { data },
      create: { userId: user.id, data },
    });
    return true;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[db] writePreferences failed:', error instanceof Error ? error.message : error);
    return false;
  }
}

export async function isDatabaseAvailable(): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    await db.user.findUnique({ where: { email: '__healthcheck__@invalid' } });
    return true;
  } catch {
    return false;
  }
}
