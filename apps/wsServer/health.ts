import type { IncomingMessage, ServerResponse } from 'node:http';

/** What makes the Prices service awake. Both are checked on every request. */
export type PricesHealthDeps = {
  /** The Redis client that reads engine events (fills, book updates) for live broadcasting is connected. */
  feedConnected: () => boolean;
  /** At least one market has a price the screens can show. */
  hasPrice: () => Promise<boolean>;
};

/** Under the frontend's 1.5 s per-request timeout. */
export const PRICES_HEALTH_TIMEOUT_MS = 1_200;

function withTimeout(work: Promise<boolean>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  return Promise.race([work.catch(() => false), timedOut]).finally(() => clearTimeout(timer));
}

/**
 * Plain HTTP handler for the server the WebSocket upgrade runs on. GET /health is 200 when awake and 503
 * otherwise; nginx forwards /ws/health as //health, so both spellings work. Anything else is 404.
 */
export function createHealthHandler(
  deps: PricesHealthDeps,
  { timeoutMs = PRICES_HEALTH_TIMEOUT_MS }: { timeoutMs?: number } = {},
) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url ?? '/').split('?')[0]!.replace(/^\/+/, '/');
    if (req.method !== 'GET' || path !== '/health') {
      res.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ status: 'not found' }));
      return;
    }

    let awake = false;
    try {
      awake = deps.feedConnected() && (await withTimeout(Promise.resolve().then(deps.hasPrice), timeoutMs));
    } catch {
      awake = false;
    }

    res
      .writeHead(awake ? 200 : 503, {
        'Content-Type': 'application/json',
        // Public status with no credentials: any page may read it.
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      })
      .end(JSON.stringify({ status: awake ? 'awake' : 'sleeping' }));
  };
}
