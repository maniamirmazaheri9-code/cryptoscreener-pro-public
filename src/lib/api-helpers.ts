import { NextResponse } from 'next/server';
import { z } from 'zod';
import { UpstreamError } from '@/lib/http';
import { apiErrorSchema, apiMetaSchema } from '@/lib/types';
import type { ApiMeta, CacheMeta } from '@/lib/types';

export const NO_STORE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

export function buildApiMeta(params: {
  cache: CacheMeta;
  provider: string;
  warnings?: string[];
  generatedAt?: string;
}): ApiMeta {
  return {
    cache: params.cache,
    provider: params.provider,
    warnings: params.warnings ?? [],
    generatedAt: params.generatedAt ?? new Date().toISOString(),
  };
}

export function jsonOk<T>(data: T, meta: ApiMeta, schema: z.ZodType<T>): NextResponse {
  const parsedData = schema.safeParse(data);
  const parsedMeta = apiMetaSchema.safeParse(meta);
  if (!parsedData.success || !parsedMeta.success) {
    // eslint-disable-next-line no-console
    console.error('[api] Response contract validation failed:', {
      data: parsedData.success ? undefined : parsedData.error.flatten(),
      meta: parsedMeta.success ? undefined : parsedMeta.error.flatten(),
    });
    return jsonError('The server generated an invalid response.', 500, 'invalid_response');
  }

  return NextResponse.json(
    { data: parsedData.data, meta: parsedMeta.data },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}

/** Cache metadata for responses that are not backed by an upstream cache. */
export function staticCacheMeta(source: string, ttlSeconds = 0): CacheMeta {
  return {
    hit: false,
    stale: false,
    ageSeconds: 0,
    ttlSeconds,
    fetchedAt: new Date().toISOString(),
    source,
  };
}

export function jsonError(
  message: string,
  status: number,
  code = 'error',
  details?: unknown,
): NextResponse {
  return NextResponse.json(
    apiErrorSchema.parse({ error: { message, code, details } }),
    { status, headers: NO_STORE_HEADERS },
  );
}

/** Maps an unknown thrown value onto a safe, non-leaking API error. */
export function errorResponse(error: unknown, fallbackMessage: string): NextResponse {
  if (error instanceof UpstreamError) {
    const status = error.status === 429 ? 503 : 502;
    return jsonError(error.message, status, 'upstream_error');
  }
  // eslint-disable-next-line no-console
  console.error('[api] Unhandled error:', error instanceof Error ? error.message : error);
  return jsonError(fallbackMessage, 500, 'internal_error');
}

export function searchParamsObject(params: URLSearchParams): Record<string, string> {
  const result: Record<string, string> = {};
  params.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/** Tiny in-process token bucket — enough to bound LLM cost per client. */
export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0, remaining: limit - 1 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      remaining: 0,
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0, remaining: limit - existing.count };
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const addresses = forwarded.split(',').map((address) => address.trim()).filter(Boolean);
    if (addresses.length > 0) return addresses[addresses.length - 1];
  }
  return request.headers.get('x-real-ip') ?? 'unknown';
}

/** Parses `?ids=a,b,c` style lists into a clean array. */
export function parseList(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}
