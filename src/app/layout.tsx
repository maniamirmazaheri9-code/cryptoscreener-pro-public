import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = {
  title: {
    default: 'CryptoScreener Pro — multi-factor crypto screener',
    template: '%s · CryptoScreener Pro',
  },
  description:
    'Screen the top 250 cryptocurrencies with transparent, explainable multi-factor scores, a strategy engine, streaming whale trades, net taker flow and an estimated liquidation heatmap.',
  applicationName: 'CryptoScreener Pro',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b0f14',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-background font-sans text-foreground">
        <SiteHeader />
        <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-5 sm:py-5">{children}</main>
        <footer className="mx-auto w-full max-w-[1500px] px-3 pb-8 pt-2 sm:px-5">
          <div className="rounded-lg border border-border bg-card/40 p-3 text-[10px] leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Analytical screening tool only.</p>
            <p className="mt-1">
              CryptoScreener Pro is not an investment adviser and does not provide financial advice.
              Scores, strategy selections, AI commentary and liquidation estimates are descriptive
              statistics of historical data, not forecasts or guarantees. Market data comes from
              CoinGecko, exchange-level feeds from Binance public endpoints, and — when an API key is
              configured — net flow and the liquidation model from CoinGlass. When a provider does
              not return a value the app says so instead of inventing one.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
