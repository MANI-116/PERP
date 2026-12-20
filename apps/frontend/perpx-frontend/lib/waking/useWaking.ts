'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { API_BASE, WS_URL } from '@/lib/config';
import { browserDeps, healthUrls, pollServices, quickCheck, type ProbeDeps } from './probes';
import {
  SERVICES,
  applyProbe,
  initialWaking,
  retryWaking,
  shouldAutoContinue,
  type ServiceId,
  type WakingState,
} from './state';

/** How often the screen re-reads the clock for the progress line, the messages and the 60 s / 120 s states. */
const TICK_MS = 250;

export type WakingMode = 'checking' | 'waiting' | 'done';

export type UseWakingOptions = {
  /**
   * Called once, when every service is awake: straight after the quick check (`waited` false), or when the
   * visitor presses Start trading or 2 s pass after the screen showed everything awake (`waited` true).
   */
  onReady: (result: { waited: boolean }) => void;
  deps?: ProbeDeps;
  urls?: Record<ServiceId, string>;
};

/**
 * Drives the Waking screen from real health checks. First a quick check: if all three services answer
 * within 800 ms, `onReady` runs straight away and the screen is never shown. Otherwise each sleeping
 * service is checked every 2 s on its own, until all are awake.
 */
export function useWaking({ onReady, deps = browserDeps, urls }: UseWakingOptions) {
  const [mode, setMode] = useState<WakingMode>('checking');
  const [state, setState] = useState<WakingState>(() => initialWaking(deps.timers.now()));
  const [now, setNow] = useState(() => deps.timers.now());
  const [round, setRound] = useState(0);

  // Latest values for callbacks that outlive a render.
  const onReadyRef = useRef(onReady);
  const stateRef = useRef(state);
  useEffect(() => {
    onReadyRef.current = onReady;
    stateRef.current = state;
  });

  const depsRef = useRef(deps);
  const urlsRef = useRef(urls ?? healthUrls(API_BASE, WS_URL));
  const finished = useRef(false);

  const finish = useCallback((waited: boolean) => {
    if (finished.current) return;
    finished.current = true;
    setMode('done');
    onReadyRef.current({ waited });
  }, []);

  // 1. Quick check.
  useEffect(() => {
    let cancelled = false;
    const { timers } = depsRef.current;
    void quickCheck(urlsRef.current, depsRef.current).then(({ allAwake, awake }) => {
      if (cancelled) return;
      if (allAwake) {
        finish(false);
        return;
      }
      const at = timers.now();
      let next = initialWaking(at);
      for (const service of SERVICES) next = applyProbe(next, service.id, awake[service.id], at);
      setState(next);
      setNow(at);
      setMode('waiting');
    });
    return () => {
      cancelled = true;
    };
  }, [finish]);

  // 2. While waiting: poll each sleeping service; Try again starts a new round.
  useEffect(() => {
    if (mode !== 'waiting') return;
    const { timers } = depsRef.current;
    const skip = SERVICES.filter((s) => stateRef.current.awake[s.id]).map((s) => s.id);
    return pollServices({
      urls: urlsRef.current,
      deps: depsRef.current,
      skip,
      onResult: (service, ok) => {
        // Read the clock when the answer arrives, not later when React runs the updater.
        const at = timers.now();
        setState((current) => applyProbe(current, service, ok, at));
      },
    });
  }, [mode, round]);

  // 3. The clock, for the time-based parts of the screen.
  useEffect(() => {
    if (mode !== 'waiting') return;
    const { timers } = depsRef.current;
    let id: unknown;
    const tick = () => {
      setNow(timers.now());
      id = timers.setTimeout(tick, TICK_MS);
    };
    id = timers.setTimeout(tick, TICK_MS);
    return () => timers.clearTimeout(id);
  }, [mode]);

  // 4. Auto-continue 2 s after the last service woke.
  useEffect(() => {
    if (mode === 'waiting' && shouldAutoContinue(state, now)) finish(true);
  }, [mode, state, now, finish]);

  const retry = useCallback(() => {
    const at = depsRef.current.timers.now();
    setState((current) => retryWaking(current, at));
    setNow(at);
    setRound((r) => r + 1);
  }, []);

  const continueNow = useCallback(() => finish(true), [finish]);

  return { mode, state, now, retry, continueNow };
}
