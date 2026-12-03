// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/server', () => {
  class FakeResponse {
    status: number;
    headers: Record<string, string>;
    private readonly body: unknown;

    constructor(body: unknown, init?: { status?: number; headers?: Record<string, string> }) {
      this.body = body;
      this.status = init?.status ?? 200;
      this.headers = init?.headers ?? {};
    }

    async json(): Promise<unknown> {
      return this.body;
    }
  }

  return {
    NextResponse: {
      json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) =>
        new FakeResponse(body, init),
    },
  };
});

vi.mock('@/lib/market-service', () => ({
  getMarketSnapshot: vi.fn(),
}));

import { GET } from '@/app/api/coins/route';
import { getMarketSnapshot } from '@/lib/market-service';
import { scoreUniverse } from '@/lib/scoring';
import { makeUniverse } from './fixtures';
import type { CacheMeta, CoinsResponse } from '@/lib/types';

type RouteRequest = Parameters<typeof GET>[0];

function request(url: string): RouteRequest {
  return { nextUrl: new URL(url) } as unknown as RouteRequest;
}

const cache: CacheMeta = {
  hit: false,
  stale: false,
  ageSeconds: 1,
  ttlSeconds: 60,
  fetchedAt: new Date().toISOString(),
  source: 'coingecko:public',
};

async function callCoins(query: string): Promise<{ status: number; payload: unknown }> {
  const response = await GET(request(`http://localhost:3000/api/coins${query}`));
  const payload = await response.json();
  return { status: response.status, payload };
}

describe('GET /api/coins', () => {
  const coins = makeUniverse(8);

  beforeEach(() => {
    vi.mocked(getMarketSnapshot).mockResolvedValue({
      coins,
      scored: scoreUniverse(coins),
      provider: 'coingecko:public',
      cache,
      generatedAt: new Date().toISOString(),
      warnings: [],
    } as never);
  });

  it('paginates the scored universe', async () => {
    const { status, payload } = await callCoins('?pageSize=5&page=1');
    expect(status).toBe(200);

    const body = payload as { data: CoinsResponse['data']; meta: { provider: string } };
    expect(body.data.coins).toHaveLength(5);
    expect(body.data.total).toBe(8);
    expect(body.data.totalPages).toBe(2);
    expect(body.data.page).toBe(1);
    expect(body.meta.provider).toBe('coingecko:public');
    // List payloads must not ship the 7-day hourly series.
    expect(body.data.coins.every((entry) => entry.coin.sparkline7d === null)).toBe(true);
  });

  it('sorts by 24h change ascending with nulls last', async () => {
    const { payload } = await callCoins('?sort=change24h&order=asc&pageSize=250');
    const body = payload as { data: CoinsResponse['data'] };
    const changes = body.data.coins
      .map((entry) => entry.coin.change24h)
      .filter((value): value is number => value !== null);

    expect(changes.length).toBeGreaterThan(1);
    expect([...changes].sort((a, b) => a - b)).toEqual(changes);
  });

  it('filters by minimum score', async () => {
    const all = await callCoins('?pageSize=250');
    const allBody = all.payload as { data: CoinsResponse['data'] };
    const threshold = allBody.data.coins[2]?.score ?? null;
    expect(threshold).not.toBeNull();

    const { payload } = await callCoins(`?minScore=${threshold}&pageSize=250`);
    const body = payload as { data: CoinsResponse['data'] };

    expect(body.data.total).toBeLessThan(allBody.data.total);
    expect(
      body.data.coins.every((entry) => entry.score !== null && entry.score >= (threshold as number)),
    ).toBe(true);
  });

  it('filters by explicit ids (used by the watchlist view)', async () => {
    const { payload } = await callCoins('?ids=bitcoin,coin-3&pageSize=250');
    const body = payload as { data: CoinsResponse['data'] };
    const ids = body.data.coins.map((entry) => entry.coin.id).sort();

    expect(ids).toEqual(['bitcoin', 'coin-3']);
  });

  it('searches by name and symbol', async () => {
    const { payload } = await callCoins('?search=coin-2&pageSize=250');
    const body = payload as { data: CoinsResponse['data'] };
    expect(body.data.coins).toHaveLength(1);
    expect(body.data.coins[0]?.coin.id).toBe('coin-2');
  });

  it('rejects invalid query parameters with a 400', async () => {
    const { status, payload } = await callCoins('?page=not-a-number');
    expect(status).toBe(400);
    const body = payload as { error: { code: string } };
    expect(body.error.code).toBe('invalid_query');
  });

  it('returns an empty page instead of failing when nothing matches', async () => {
    const { status, payload } = await callCoins('?search=zzzz-not-a-coin');
    expect(status).toBe(200);
    const body = payload as { data: CoinsResponse['data'] };
    expect(body.data.total).toBe(0);
    expect(body.data.coins).toEqual([]);
    expect(body.data.totalPages).toBe(1);
  });
});
