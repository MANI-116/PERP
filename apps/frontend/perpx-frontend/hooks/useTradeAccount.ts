"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchOpenOrders, fetchOpenPositions, type OpenOrder, type OpenPosition } from "@/lib/trade/api";

export const ACCOUNT_POLL_INTERVAL_MS = 5_000;

/** The user's open positions and this market's open orders, refreshed on a timer and on demand. */
export function useTradeAccount(marketId: string, enabled: boolean) {
  const [positions, setPositions] = useState<OpenPosition[]>([]);
  const [orders, setOrders] = useState<OpenOrder[]>([]);
  // Bumped by refresh() to reload at once, e.g. after placing or cancelling an order.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const load = async () => {
      try {
        const [nextPositions, nextOrders] = await Promise.all([
          fetchOpenPositions(marketId),
          fetchOpenOrders(marketId),
        ]);
        if (cancelled) return;
        setPositions(nextPositions);
        setOrders(nextOrders);
      } catch (error) {
        if (!cancelled) console.error("useTradeAccount: refresh failed", error);
      }
    };

    void load();
    const timer = setInterval(load, ACCOUNT_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [marketId, enabled, reloadKey]);

  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  return { positions, orders, refresh };
}
