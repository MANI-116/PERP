'use client';

import { useEffect, useState } from 'react';

import { fetchMarketOrders } from '@/lib/portfolio/api';
import { pastOrders, type PastOrder } from '@/lib/portfolio/pastOrders';

export type PastOrdersState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; orders: PastOrder[] };

/**
 * Orders that are over, across the given markets, newest first. Loaded once per market list.
 * `marketIds` is null while the market list is not known yet.
 */
export function usePastOrders(marketIds: string[] | null, enabled: boolean): PastOrdersState {
  const [state, setState] = useState<PastOrdersState>({ status: 'loading' });
  const key = marketIds?.join(',') ?? null;

  useEffect(() => {
    if (!enabled || !key) return;
    const controller = new AbortController();

    Promise.all(key.split(',').map((id) => fetchMarketOrders(id, controller.signal)))
      .then((lists) => {
        if (!controller.signal.aborted) setState({ status: 'ready', orders: pastOrders(lists.flat()) });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('usePastOrders:', error);
        setState({ status: 'error' });
      });

    return () => controller.abort();
  }, [key, enabled]);

  if (key === '') return { status: 'ready', orders: [] };
  return state;
}
