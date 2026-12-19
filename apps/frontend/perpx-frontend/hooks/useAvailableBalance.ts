"use client";

import { useEffect, useState } from "react";

import { API_BASE } from "@/lib/config";

/** The balance has no push channel yet, so it is polled. */
export const BALANCE_POLL_INTERVAL_MS = 10_000;

const REFRESH_EVENT = "perpx:balance-changed";

/**
 * Ask every balance display to refetch now, e.g. after placing an order,
 * adding test funds or closing a position.
 */
export function requestBalanceRefresh(): void {
  window.dispatchEvent(new Event(REFRESH_EVENT));
}

/**
 * The account's available collateral from `GET /equity/available`, as the raw
 * scaled integer string the engine returns (format it with `formatUnits`).
 * Null until the first answer arrives; a failed refresh keeps the last value.
 */
export function useAvailableBalance(enabled: boolean): string | null {
  const [available, setAvailable] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    let inFlight = false;

    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(`${API_BASE}/equity/available`, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`balance request failed: ${res.status}`);
        const body = await res.json();
        const raw = body?.data?.available;
        if (typeof raw === "string" && /^-?\d+$/.test(raw)) {
          setAvailable(raw);
        }
      } catch (error) {
        if (!controller.signal.aborted) console.error("useAvailableBalance:", error);
      } finally {
        inFlight = false;
      }
    };

    void load();
    const interval = setInterval(load, BALANCE_POLL_INTERVAL_MS);
    window.addEventListener(REFRESH_EVENT, load);

    return () => {
      controller.abort();
      clearInterval(interval);
      window.removeEventListener(REFRESH_EVENT, load);
    };
  }, [enabled]);

  return enabled ? available : null;
}
