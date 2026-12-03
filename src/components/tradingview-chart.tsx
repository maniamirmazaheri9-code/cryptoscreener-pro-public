'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const TIMEFRAMES = [
  { label: '15m', value: '15' },
  { label: '1H', value: '60' },
  { label: '4H', value: '240' },
  { label: '1D', value: 'D' },
  { label: '1W', value: 'W' },
] as const;

type Timeframe = (typeof TIMEFRAMES)[number]['value'];

/**
 * Official TradingView Advanced Chart widget — real, interactive candlesticks.
 * Nothing is drawn locally: the iframe is TradingView's own chart.
 */
export function TradingViewChart({
  symbol,
  exchange = 'BINANCE',
  height = 460,
}: {
  symbol: string;
  exchange?: string;
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('D');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = '';
    setFailed(false);

    const widget = document.createElement('div');
    widget.className = 'tradingview-widget-container__widget';
    widget.style.height = '100%';
    widget.style.width = '100%';
    container.appendChild(widget);

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.onerror = () => setFailed(true);
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: `${exchange}:${symbol.toUpperCase()}USDT`,
      interval: timeframe,
      timezone: 'Etc/UTC',
      theme: 'dark',
      style: '1',
      locale: 'en',
      backgroundColor: 'rgba(15, 18, 25, 1)',
      gridColor: 'rgba(38, 43, 56, 0.6)',
      hide_side_toolbar: false,
      allow_symbol_change: false,
      withdateranges: true,
      calendar: false,
      studies: ['Volume@tv-basicstudies'],
      support_host: 'https://www.tradingview.com',
    });
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [symbol, exchange, timeframe]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {TIMEFRAMES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setTimeframe(item.value)}
              className={cn(
                'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                timeframe === item.value
                  ? 'bg-secondary text-foreground'
                  : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-muted-foreground">
          Chart by TradingView · real candles
        </span>
      </div>

      <div
        className="tradingview-widget-container overflow-hidden rounded-lg border border-border bg-card"
        style={{ height }}
      >
        <div ref={containerRef} className="h-full w-full" />
      </div>

      {failed ? (
        <p className="text-[11px] text-warn">
          The TradingView widget could not be loaded (network or ad-blocker). The chart is served by
          TradingView, not by this app, so no substitute price chart is drawn.
        </p>
      ) : null}
    </div>
  );
}
