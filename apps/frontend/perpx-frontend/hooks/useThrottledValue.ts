"use client";

import { useEffect, useRef, useState } from "react";

/** About four visible changes a second keeps rolling numbers smooth. */
export const LIVE_UPDATE_INTERVAL_MS = 250;

/**
 * Throttle a fast-changing value (WebSocket prices, balances) for display.
 *
 * - A change after a quiet interval shows at once.
 * - During the interval further changes are held back, at most one update
 *   per interval reaches the screen.
 * - When the interval ends, the latest value is shown, so the end of a
 *   burst is never dropped.
 */
export function useThrottledValue<T>(
  value: T,
  intervalMs: number = LIVE_UPDATE_INTERVAL_MS,
): T {
  const [shown, setShown] = useState(value);
  // The value is "cooling" for one interval after anything is shown,
  // including the first render.
  const [cooling, setCooling] = useState(true);
  const [cycle, setCycle] = useState(0);

  const latest = useRef(value);
  const shownRef = useRef(shown);

  // Not cooling: show a new value straight away and start a new interval.
  // (Adjusting state during render is React's pattern for reacting to props.)
  if (!cooling && !Object.is(value, shown)) {
    setShown(value);
    setCooling(true);
  }

  useEffect(() => {
    latest.current = value;
    shownRef.current = shown;
  });

  useEffect(() => {
    if (!cooling) return;

    const timer = setTimeout(() => {
      if (!Object.is(latest.current, shownRef.current)) {
        setShown(latest.current);
        setCycle((count) => count + 1);
      } else {
        setCooling(false);
      }
    }, intervalMs);

    return () => clearTimeout(timer);
  }, [cooling, cycle, intervalMs]);

  return shown;
}
