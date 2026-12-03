'use client';

import { useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { LoadingBlock } from '@/components/states';
import { formatDateTime } from '@/lib/format';
import type { AiAnalysis, ApiMeta, StrategyId, Weights } from '@/lib/types';

export function AiAnalysisPanel({
  coinId,
  symbol,
  defaultEnabled,
  strategyId,
  customWeights,
  selectCount,
  minScore,
  minVolumeUsd,
}: {
  coinId: string;
  symbol: string;
  defaultEnabled: boolean;
  strategyId: StrategyId;
  customWeights: Weights;
  selectCount: number;
  minScore: number;
  minVolumeUsd: number;
}) {
  const [enabled, setEnabled] = useState(defaultEnabled);
  const [analysis, setAnalysis] = useState<AiAnalysis | null>(null);
  const [meta, setMeta] = useState<ApiMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setEnabled(defaultEnabled);
  }, [defaultEnabled]);

  const request = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          coinId,
          strategy: strategyId,
          count: selectCount,
          minScore,
          minVolumeUsd,
          ...(strategyId === 'balanced' || strategyId === 'custom' ? { customWeights } : {}),
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { data?: AiAnalysis; meta?: ApiMeta; error?: { message?: string } }
        | null;
      if (!response.ok) {
        setError(payload?.error?.message ?? `Request failed (${response.status})`);
        return;
      }
      setAnalysis(payload?.data ?? null);
      setMeta(payload?.meta ?? null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  }, [coinId, strategyId, customWeights, selectCount, minScore, minVolumeUsd]);

  useEffect(() => {
    if (enabled) void request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, coinId, strategyId, customWeights, selectCount, minScore, minVolumeUsd]);

  return (
    <Card>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              AI Analysis
            </CardTitle>
            <CardDescription>
              Optional server-side commentary on verified scores and market data only.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="ai-toggle" className="text-[11px] text-muted-foreground">
              Enable
            </Label>
            <Switch
              id="ai-toggle"
              checked={enabled}
              onCheckedChange={setEnabled}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-2">
        {!enabled ? (
          <p className="rounded-lg border border-border bg-muted/30 px-3 py-4 text-center text-xs text-muted-foreground">
            AI commentary is off. Turning it on requests one server-side analysis for {symbol}; the
            deterministic summary (built from the same verified numbers) is used whenever an LLM is
            not configured or fails.
          </p>
        ) : null}

        {enabled && loading ? <LoadingBlock label="Analysing verified data" /> : null}

        {enabled && error && !loading ? (
          <p className="rounded-lg border border-bear/30 bg-bear/5 px-3 py-4 text-xs text-bear">
            {error}
          </p>
        ) : null}

        {enabled && analysis && !loading ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={analysis.source === 'llm' ? 'default' : 'secondary'} className="font-normal">
                {analysis.source === 'llm'
                  ? `LLM · ${analysis.model ?? 'model'}`
                  : 'Deterministic summary'}
              </Badge>
              <span className="text-[10px] text-muted-foreground">
                {formatDateTime(analysis.generatedAt)}
              </span>
              {meta ? (
                <span className="text-[10px] text-muted-foreground">
                  cached {Math.round(meta.cache.ageSeconds)}s
                </span>
              ) : null}
            </div>

            <div className="whitespace-pre-line rounded-lg border border-border bg-card/60 p-3 text-xs leading-relaxed text-foreground/90">
              {analysis.analysis}
            </div>

            {analysis.reason ? (
              <p className="text-[10px] text-muted-foreground">{analysis.reason}</p>
            ) : null}

            <p className="rounded-md border border-border bg-muted/30 p-2 text-[10px] leading-relaxed text-muted-foreground">
              {analysis.disclaimer}
            </p>

            <Button size="sm" variant="outline" onClick={() => void request()} disabled={loading}>
              Regenerate
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
