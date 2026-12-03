import { env, isLlmConfigured } from '@/lib/env';
import { fetchJson } from '@/lib/http';
import type { AiAnalysis, ScoredCoin, StrategyPick } from '@/lib/types';
import { round } from '@/lib/utils';

export const AI_DISCLAIMER =
  'AI-generated commentary on verified market data supplied by this app. It contains no forecast, target, position size or recommendation, and it is not financial advice.';

export const AI_DISABLED_REASON =
  'No LLM is configured on the server (set AI_PROVIDER and AI_API_KEY). The deterministic summary below is generated entirely by the scoring engine.';

export interface AiContext {
  scored: ScoredCoin;
  pick: StrategyPick | null;
}

function signed(value: number | null, digits = 2): string {
  if (value === null) return 'unavailable';
  const sign = value > 0 ? '+' : '';
  return `${sign}${round(value, digits).toFixed(digits)}%`;
}

/** Fully deterministic, data-only narrative — always available, no network. */
export function buildDeterministicAnalysis(context: AiContext): string {
  const { scored, pick } = context;
  const coin = scored.coin;
  const lines: string[] = [];

  lines.push(
    `${coin.name} (${coin.symbol.toUpperCase()}) scores ${
      scored.score === null ? 'no score' : `${round(scored.score, 1)}/100`
    } on methodology ${scored.methodologyVersion}, with ${Math.round(
      scored.coverage * 100,
    )}% factor coverage, data quality "${scored.dataQuality}" and confidence ${round(
      scored.confidence,
      1,
    )}/100.`,
  );

  const available = scored.factors.filter((factor) => factor.available && factor.score !== null);
  if (available.length > 0) {
    lines.push(
      `Factor scores: ${available
        .map(
          (factor) =>
            `${factor.label} ${round(factor.score as number, 1)}/100 (weight ${Math.round(
              factor.weight * 100,
            )}%)`,
        )
        .join('; ')}.`,
    );
    const strongest = [...available].sort(
      (a, b) => (b.score as number) - (a.score as number),
    )[0];
    const weakest = [...available].sort((a, b) => (a.score as number) - (b.score as number))[0];
    if (strongest && weakest && strongest.key !== weakest.key) {
      lines.push(
        `The strongest read is ${strongest.label} at ${round(strongest.score as number, 1)}/100 and the weakest is ${weakest.label} at ${round(weakest.score as number, 1)}/100.`,
      );
    }
  }

  const missing = scored.factors.filter((factor) => !factor.available);
  if (missing.length > 0) {
    lines.push(
      `Excluded factors (no usable data, never treated as zero): ${missing
        .map((factor) => factor.label)
        .join(', ')}.`,
    );
  }

  lines.push(
    `Market context: price ${coin.price === null ? 'unavailable' : `$${coin.price}`}; 24h change ${signed(
      coin.change24h,
    )}; 7d change ${signed(coin.change7d)}; 30d change ${signed(coin.change30d)}; 24h volume ${
      coin.volume24h === null ? 'unavailable' : `$${Math.round(coin.volume24h).toLocaleString('en-US')}`
    }; market-cap rank ${coin.marketCapRank ?? 'unavailable'}.`,
  );

  if (pick) {
    lines.push(
      `Strategy context: rank #${pick.rank} under ${pick.strategyScore.toFixed(
        1,
      )}/100 strategy score and ${pick.confidenceScore.toFixed(1)}/100 confidence.`,
    );
  }

  if (scored.warnings.length > 0) {
    lines.push(`Data warnings: ${scored.warnings.join(' ')}`);
  }

  lines.push(
    'This is a descriptive reading of past price and volume statistics, not a forecast, and it is not investment advice.',
  );

  return lines.join('\n\n');
}

function buildDataBlock(context: AiContext): string {
  const { scored, pick } = context;
  const coin = scored.coin;

  return JSON.stringify(
    {
      coin: {
        id: coin.id,
        symbol: coin.symbol,
        name: coin.name,
        priceUsd: coin.price,
        marketCapUsd: coin.marketCap,
        marketCapRank: coin.marketCapRank,
        volume24hUsd: coin.volume24h,
        change1hPercent: coin.change1h,
        change24hPercent: coin.change24h,
        change7dPercent: coin.change7d,
        change30dPercent: coin.change30d,
        allTimeHighUsd: coin.ath,
        percentBelowAllTimeHigh: coin.athChangePercentage,
        circulatingSupply: coin.circulatingSupply,
        maxSupply: coin.maxSupply,
        lastUpdated: coin.lastUpdated,
      },
      scoring: {
        methodologyVersion: scored.methodologyVersion,
        score: scored.score,
        confidence: scored.confidence,
        coverage: scored.coverage,
        dataQuality: scored.dataQuality,
        factors: scored.factors.map((factor) => ({
          key: factor.key,
          label: factor.label,
          available: factor.available,
          score: factor.score,
          weight: factor.weight,
          contribution: factor.contribution,
          explanation: factor.explanation,
        })),
        warnings: scored.warnings,
      },
      strategy: pick
        ? {
            rank: pick.rank,
            strategyScore: pick.strategyScore,
            confidenceScore: pick.confidenceScore,
            selectionReason: pick.selectionReason,
            keyFactors: pick.keyFactors,
            riskNotes: pick.riskNotes,
          }
        : null,
    },
    null,
    2,
  );
}

const SYSTEM_PROMPT = [
  'You are a quantitative market analyst embedded in a cryptocurrency screening tool.',
  'You receive a JSON block of verified market data and factor scores.',
  'Rules you must never break:',
  '1. Use ONLY numbers present in the JSON. Never invent, estimate or extrapolate any figure.',
  '2. If a field is null, say the data is unavailable. Never guess it.',
  '3. Never predict a price, give a target, state expected returns, or recommend buying or selling.',
  '4. Never give financial advice or tell the reader what to do with money.',
  '5. Be explicit that the score is a descriptive statistic of past data, not a forecast.',
  '6. Write 3 short paragraphs of plain prose: (a) what the scores say, (b) what the market data shows, (c) which risks and missing data matter most.',
  '7. Do not use markdown headings or bullet lists. No emojis.',
].join('\n');

async function callOpenAi(userPrompt: string): Promise<string> {
  const payload = await fetchJson<unknown>({
    url: `${env.ai.baseUrl.replace(/\/$/, '')}/chat/completions`,
    label: 'LLM chat completion',
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.ai.apiKey ?? ''}`,
    },
    body: JSON.stringify({
      model: env.ai.model,
      temperature: 0.2,
      max_tokens: 700,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
    timeoutMs: env.ai.timeoutMs,
    maxRetries: 1,
  });

  const parsed = payload as {
    choices?: { message?: { content?: string } }[];
  };
  const text = parsed.choices?.[0]?.message?.content;
  if (!text || typeof text !== 'string') throw new Error('LLM returned no text');
  return text.trim();
}

async function callAnthropic(userPrompt: string): Promise<string> {
  const payload = await fetchJson<unknown>({
    url: `${env.ai.baseUrl.replace(/\/$/, '')}/messages`,
    label: 'Anthropic messages',
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': env.ai.apiKey ?? '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: env.ai.model,
      max_tokens: 700,
      temperature: 0.2,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    }),
    timeoutMs: env.ai.timeoutMs,
    maxRetries: 1,
  });

  const parsed = payload as { content?: { type?: string; text?: string }[] };
  const text = parsed.content?.find((part) => part.type === 'text')?.text;
  if (!text || typeof text !== 'string') throw new Error('LLM returned no text');
  return text.trim();
}

/**
 * Optional server-side AI analysis. Falls back to the deterministic narrative
 * whenever the LLM is unconfigured, slow, or returns nothing usable.
 */
export async function generateAiAnalysis(context: AiContext): Promise<AiAnalysis> {
  const { scored } = context;
  const generatedAt = new Date().toISOString();

  if (!isLlmConfigured) {
    return {
      coinId: scored.coin.id,
      enabled: false,
      source: 'deterministic',
      model: null,
      analysis: buildDeterministicAnalysis(context),
      generatedAt,
      disclaimer: AI_DISCLAIMER,
      reason: AI_DISABLED_REASON,
    };
  }

  const userPrompt = [
    `Verified data for ${scored.coin.name} (${scored.coin.symbol.toUpperCase()}):`,
    buildDataBlock(context),
    'Write the three paragraphs now, following every rule.',
  ].join('\n\n');

  try {
    const text =
      env.ai.provider === 'anthropic'
        ? await callAnthropic(userPrompt)
        : await callOpenAi(userPrompt);

    return {
      coinId: scored.coin.id,
      enabled: true,
      source: 'llm',
      model: env.ai.model,
      analysis: text.slice(0, 4000),
      generatedAt,
      disclaimer: AI_DISCLAIMER,
      reason: null,
    };
  } catch (error) {
    return {
      coinId: scored.coin.id,
      enabled: false,
      source: 'deterministic',
      model: null,
      analysis: buildDeterministicAnalysis(context),
      generatedAt,
      disclaimer: AI_DISCLAIMER,
      reason: `LLM analysis failed (${error instanceof Error ? error.message : 'unknown error'}); the deterministic summary is shown instead.`,
    };
  }
}
