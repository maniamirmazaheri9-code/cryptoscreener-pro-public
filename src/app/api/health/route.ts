import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/api-helpers';
import { isDatabaseAvailable } from '@/lib/db';
import {
  env,
  hasCoingeckoKey,
  hasCoinglassKey,
  isDevLoginEnabled,
  isGoogleAuthConfigured,
  isLlmConfigured,
} from '@/lib/env';
import { METHODOLOGY_VERSION } from '@/lib/scoring';
import { healthResponseSchema, type HealthResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const startedAt = Date.now();

export async function GET() {
  const database = await isDatabaseAvailable();

  const payload: HealthResponse = {
    status: 'ok',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    features: {
      googleAuth: isGoogleAuthConfigured,
      devLogin: isDevLoginEnabled,
      database,
      llm: isLlmConfigured,
      coingeckoKey: hasCoingeckoKey,
      binancePublic: true,
      coinglass: hasCoinglassKey,
    },
    config: {
      cacheTtlSeconds: env.cache.marketTtlSeconds,
      maxStaleSeconds: env.cache.maxStaleSeconds,
      methodologyVersion: METHODOLOGY_VERSION,
    },
  };

  return NextResponse.json(healthResponseSchema.parse(payload), {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
