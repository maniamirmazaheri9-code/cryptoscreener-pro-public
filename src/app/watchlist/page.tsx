import type { Metadata } from 'next';
import { WatchlistClient } from '@/components/watchlist-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Watchlist',
  description: 'Your saved coins with live prices, 24h/7d change and multi-factor scores.',
};

export default function WatchlistPage() {
  return <WatchlistClient />;
}
