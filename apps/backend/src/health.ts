/**
 * Health probes for the Waking screen. A probe answers within its timeout whatever the service does, and is
 * awake only when the real check passed in time. Pure: no Redis or database here, so it is easy to test.
 */

export type Probe = () => Promise<boolean>;

export type ProbeOptions = {
  /** Give up after this long and report not awake. Keep it under the frontend's 1.5 s request timeout. */
  timeoutMs: number;
  /** Reuse an awake answer for this long. Not-awake answers are never reused. */
  cacheMs?: number;
  now?: () => number;
};

/**
 * Wrap a check so that it never throws, never takes longer than `timeoutMs`, and runs at most once at a
 * time: callers that arrive while a check is running share it. A timed-out check is dropped, so the next
 * call starts a fresh one instead of waiting on the hung one.
 */
export function createProbe(check: Probe, { timeoutMs, cacheMs = 0, now = Date.now }: ProbeOptions): Probe {
  let running: Promise<boolean> | null = null;
  let awakeUntil = -Infinity;

  return () => {
    if (now() < awakeUntil) return Promise.resolve(true);
    if (running) return running;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const answered = Promise.resolve()
      .then(check)
      .then((ok) => ok === true)
      .catch(() => false);

    const current = Promise.race([answered, timedOut]).then((ok) => {
      clearTimeout(timer);
      if (running === current) running = null;
      if (ok && cacheMs > 0) awakeUntil = now() + cacheMs;
      return ok;
    });
    running = current;
    return current;
  };
}
