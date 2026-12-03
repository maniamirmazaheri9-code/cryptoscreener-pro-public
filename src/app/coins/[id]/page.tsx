import type { Metadata } from 'next';
import { CoinDetailClient } from '@/components/coin-detail-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Coin detail',
  description:
    'Live chart, multi-factor score breakdown, net taker flow, whale trades and an estimated liquidation heatmap.',
};

export default function CoinDetailPage({ params }: { params: { id: string } }) {
  return <CoinDetailClient coinId={params.id} />;
}
