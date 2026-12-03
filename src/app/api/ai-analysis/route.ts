import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { generateAiAnalysis } from '@/lib/ai';
import {
  buildApiMeta,
  clientKey,
  errorResponse,
  jsonError,
  jsonOk,
  rateLimit,
} from '@/lib/api-helpers';
import { withCache } from '@/lib/cache';
import { env } from '@/lib/env';
import { findScoredCoin } from '@/lib/market-service';
import { findBenchmark } from '@/lib/scoring';
import { resolveStrategy } from '@/lib/strategies';
import { selectPicks } from '@/lib/strategy-selection';
import { aiAnalysisSchema, weightsSchema, type AiAnalysis, type Weights } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const bodySchema = z.object({
  coinId: z.string().min(1).max(120),
  strategy: z.string().max(40).optional(),
  count: z.number().int().min(10).max(20).optional(),
  minScore: z.number().min(0).max(100).optional(),
  minVolumeUsd: z.number().min(0).optional(),
  customWeights: weightsSchema.partial().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const key = clientKey(request);
    const dailyLimit = rateLimit(`ai:day:${key}`, env.ai.requestsPerDay, 86_400_000);
    if (!dailyLimit.allowed) {
      return jsonError(
        `Daily AI analysis limit reached: at most ${env.ai.requestsPerDay} requests per client per day. Retry in ${dailyLimit.retryAfterSeconds}s.`,
        429,
        'daily_rate_limited',
      );
    }

    const minuteLimit = rateLimit(`ai:minute:${key}`, env.ai.requestsPerMinute, 60_000);
    if (!minuteLimit.allowed) {
      return jsonError(
        `Rate limit reached: at most ${env.ai.requestsPerMinute} AI analyses per minute. Retry in ${minuteLimit.retryAfterSeconds}s.`,
        429,
        'rate_limited',
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('A valid coinId is required.', 400, 'invalid_body');
    }

    const found = await findScoredCoin(parsed.data.coinId);
    if (!found) {
      return jsonError(
        `"${parsed.data.coinId}" is not in the current top-250 snapshot.`,
        404,
        'coin_not_found',
      );
    }

    const strategy = resolveStrategy(parsed.data.strategy, {
      selectCount: parsed.data.count ?? null,
      minScore: parsed.data.minScore ?? null,
      minVolumeUsd: parsed.data.minVolumeUsd ?? null,
      customWeights: parsed.data.customWeights as Partial<Weights> | undefined,
    });
    const picks = selectPicks(found.snapshot.scored, strategy, {
      btc: findBenchmark(found.snapshot.coins),
    });
    const pick = picks.find((entry) => entry.coinId === found.scored.coin.id) ?? null;

    // Cost control: one cached analysis per coin per 10 minutes, and the
    // request rate above is capped per client.
    const outcome = await withCache<AiAnalysis>({
      key: `ai:${found.scored.coin.id}:${env.ai.model}:${strategy.id}:${JSON.stringify(strategy)}`,
      ttlSeconds: 600,
      maxStaleSeconds: 1800,
      loader: async () => ({
        value: await generateAiAnalysis({ scored: found.scored, pick }),
        source: env.ai.apiKey ? `llm:${env.ai.model}` : 'deterministic',
      }),
    });

    return jsonOk(
      outcome.value,
      buildApiMeta({
        cache: outcome.meta,
        provider: found.snapshot.provider,
        warnings: found.snapshot.warnings,
        generatedAt: found.snapshot.generatedAt,
      }),
      aiAnalysisSchema,
    );
  } catch (error) {
    return errorResponse(error, 'The AI analysis could not be generated.');
  }
}
