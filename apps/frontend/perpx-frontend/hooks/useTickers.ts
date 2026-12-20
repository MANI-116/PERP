"use client";

import { useEffect, useState } from "react";

import { API_BASE } from "@/lib/config";
import type { Ticker } from "@/types";
import { TICKER_POLL_INTERVAL_MS } from "./useTicker";

/** 24h tickers for every market, keyed by market id. */
export function useTickers(): Record<string, Ticker> {
  const [tickers, setTickers] = useState<Record<string, Ticker>>({});

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch(`${API_BASE}/tickers`, { signal: controller.signal });
        const data = await res.json();
        const list: Ticker[] = data?.tickers ?? [];
        setTickers(Object.fromEntries(list.map((ticker) => [ticker.marketId, ticker])));
      } catch (error) {
        if (!controller.signal.aborted) console.error("useTickers:", error);
      }
    }

    void load();
    const timer = setInterval(load, TICKER_POLL_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, []);

  return tickers;
}
