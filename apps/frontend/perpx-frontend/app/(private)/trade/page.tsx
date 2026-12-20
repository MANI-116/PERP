import { redirect } from 'next/navigation';

import { API_BASE } from '@/lib/config';
import type { BackendMarket } from '@/types';

export const dynamic = 'force-dynamic';

const DEFAULT_SYMBOL = 'BTCUSDT';

/** "Trade" in the header opens Bitcoin, or the first market if Bitcoin is not listed. */
export default async function TradeIndexPage() {
  let markets: BackendMarket[] = [];
  try {
    const res = await fetch(`${API_BASE}/markets`, { cache: 'no-store' });
    markets = (await res.json())?.markets ?? [];
  } catch (error) {
    console.error('trade: could not load markets', error);
  }

  const target = markets.find((m) => m.symbol === DEFAULT_SYMBOL) ?? markets[0];
  redirect(target ? `/trade/${target.symbol}` : '/markets');
}
