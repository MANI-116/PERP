'use client';

import { useCallback, useEffect, useState } from 'react';

import { fetchCollateral, fetchMarkets } from '@/lib/portfolio/api';
import { fetchOpenPositions, type OpenPosition } from '@/lib/trade/api';
import type { BackendMarket } from '@/types';

export const OVERVIEW_POLL_INTERVAL_MS = 5_000;

export type AccountOverview = {
  /** loading until the first answer; error only when nothing could be loaded at all. */
  status: 'loading' | 'ready' | 'error';
  available: bigint;
  locked: bigint;
  positions: OpenPosition[];
  markets: BackendMarket[];
  refresh: () => void;
};

type Loaded = Omit<AccountOverview, 'refresh' | 'status'> & { status: 'ready' | 'error' };

/**
 * Collateral, every open position and the market list, refreshed on a timer and on demand. A failed refresh keeps
 * the last good answer. Disabled (logged out) it stays in `loading` and sends nothing.
 */
export function useAccountOverview(enabled: boolean): AccountOverview {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();

    const load = async () => {
      try {
        const markets = await fetchMarkets(controller.signal);
        // The engine returns positions in every market whatever market the path names, so any id will do.
        const [collateral, positions] = await Promise.all([
          fetchCollateral(controller.signal),
          markets[0] ? fetchOpenPositions(markets[0].id) : Promise.resolve([]),
        ]);
        if (controller.signal.aborted) return;
        setLoaded({ status: 'ready', ...collateral, positions, markets });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('useAccountOverview: refresh failed', error);
        setLoaded((last) =>
          last ?? { status: 'error', available: 0n, locked: 0n, positions: [], markets: [] },
        );
      }
    };

    void load();
    const timer = setInterval(load, OVERVIEW_POLL_INTERVAL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [enabled, reloadKey]);

  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  if (!enabled || loaded === null) {
    return { status: 'loading', available: 0n, locked: 0n, positions: [], markets: [], refresh };
  }
  return { ...loaded, refresh };
}
