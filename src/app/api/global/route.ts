import { errorResponse, jsonOk } from '@/lib/api-helpers';
import { getGlobalOverview, getMarketSnapshot } from '@/lib/market-service';
import { globalMarketDataSchema } from '@/lib/types';
import type { GlobalResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const snapshot = await getMarketSnapshot();
    const overview = await getGlobalOverview(snapshot);

    const payload: GlobalResponse = { data: overview.data, meta: overview.meta };
    return jsonOk(payload.data, payload.meta, globalMarketDataSchema);
  } catch (error) {
    return errorResponse(error, 'The market overview could not be loaded.');
  }
}
