/**
 * Health requests for the Waking screen. The fetcher and the timers are passed in, so tests drive them with
 * a fake network and a fake clock. Every request has its own AbortController and timeout, and the three
 * services are checked independently, so one slow service never holds the others back.
 */
import { PROBE_INTERVAL_MS, PROBE_TIMEOUT_MS, QUICK_CHECK_MS, SERVICES, type ServiceId } from './state';

export type HealthFetcher = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean }>;

export type Timers = {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
};

export type ProbeDeps = { fetcher: HealthFetcher; timers: Timers };

export const browserFetcher: HealthFetcher = (url, { signal }) =>
  fetch(url, { signal, cache: 'no-store', credentials: 'omit' });

export const browserTimers: Timers = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
};

export const browserDeps: ProbeDeps = { fetcher: browserFetcher, timers: browserTimers };

const trimSlash = (url: string) => url.replace(/\/+$/, '');

/**
 * Engine and Account are on the backend; Prices is the WebSocket server, asked over plain HTTP on the same
 * host and path (wss://host/ws → https://host/ws/health, which nginx forwards to the server's GET /health).
 */
export function healthUrls(apiBase: string, wsUrl: string): Record<ServiceId, string> {
  const api = trimSlash(apiBase);
  const ws = trimSlash(wsUrl).replace(/^ws(s?):/i, 'http$1:');
  return { prices: `${ws}/health`, engine: `${api}/health/engine`, account: `${api}/health/account` };
}

/** One request: true only for a 2xx answer within `timeoutMs`. Never throws. */
export function probeOnce(url: string, { fetcher, timers }: ProbeDeps, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  const controller = new AbortController();
  return new Promise<boolean>((resolve) => {
    const timer = timers.setTimeout(() => {
      controller.abort();
      resolve(false);
    }, timeoutMs);
    const settle = (ok: boolean) => {
      timers.clearTimeout(timer);
      resolve(ok);
    };
    try {
      fetcher(url, { signal: controller.signal }).then(
        (res) => settle(res.ok),
        () => settle(false),
      );
    } catch {
      settle(false);
    }
  });
}

/**
 * Check all three at once and wait at most `windowMs`. `allAwake` means the screen can be skipped;
 * `awake` says which answered, so the screen starts with those candles already awake.
 */
export async function quickCheck(
  urls: Record<ServiceId, string>,
  deps: ProbeDeps,
  windowMs = QUICK_CHECK_MS,
): Promise<{ allAwake: boolean; awake: Record<ServiceId, boolean> }> {
  const answers = await Promise.all(SERVICES.map((service) => probeOnce(urls[service.id], deps, windowMs)));
  const awake = Object.fromEntries(SERVICES.map((service, i) => [service.id, answers[i]])) as Record<
    ServiceId,
    boolean
  >;
  return { allAwake: answers.every(Boolean), awake };
}

/**
 * Check each sleeping service every `intervalMs` (start to start) until it answers, then stop checking it.
 * Returns a function that stops everything; results that arrive after it are dropped.
 */
export function pollServices({
  urls,
  deps,
  onResult,
  skip = [],
  intervalMs = PROBE_INTERVAL_MS,
  timeoutMs = PROBE_TIMEOUT_MS,
}: {
  urls: Record<ServiceId, string>;
  deps: ProbeDeps;
  onResult: (service: ServiceId, ok: boolean) => void;
  skip?: readonly ServiceId[];
  intervalMs?: number;
  timeoutMs?: number;
}): () => void {
  const { timers } = deps;
  let stopped = false;
  const scheduled = new Set<unknown>();

  function loop(service: ServiceId) {
    if (stopped) return;
    const started = timers.now();
    void probeOnce(urls[service], deps, timeoutMs).then((ok) => {
      if (stopped) return;
      onResult(service, ok);
      if (ok) return;
      const wait = Math.max(0, intervalMs - (timers.now() - started));
      const id = timers.setTimeout(() => {
        scheduled.delete(id);
        loop(service);
      }, wait);
      scheduled.add(id);
    });
  }

  for (const service of SERVICES) {
    if (!skip.includes(service.id)) loop(service.id);
  }

  return () => {
    stopped = true;
    for (const id of scheduled) timers.clearTimeout(id);
    scheduled.clear();
  };
}

/**
 * Fire one request at each service and forget about it. The landing page calls this as soon as it loads,
 * so the sleeping machine starts waking while the visitor reads.
 */
export function nudgeServices(urls: Record<ServiceId, string>, fetcher: HealthFetcher = browserFetcher): void {
  for (const service of SERVICES) {
    try {
      fetcher(urls[service.id], { signal: new AbortController().signal }).catch(() => {});
    } catch {
      // Nothing to do: this request only exists to wake the machine.
    }
  }
}
