/**
 * GET /health on the WebSocket server (reached as /ws/health through nginx) drives the "Prices" candle.
 * Prices is awake only when this process answers, its Redis feed of engine events is connected, and there
 * is a price to show. 200 when awake, 503 otherwise, always within 1.5 s.
 */
import { afterEach, describe, expect, it } from 'bun:test';
import http from 'node:http';
import { createHealthHandler, type PricesHealthDeps } from '../health';

let server: http.Server | null = null;

async function serve(deps: Partial<PricesHealthDeps> = {}, timeoutMs = 200) {
  const handler = createHealthHandler(
    { feedConnected: () => true, hasPrice: async () => true, ...deps },
    { timeoutMs },
  );
  server = http.createServer(handler);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as { port: number };
  return (path: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port}${path}`, init);
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

describe('GET /health (Prices)', () => {
  it('should be 200 and awake when the feed is connected and a price exists', async () => {
    const get = await serve();

    const res = await get('/health');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'awake' });
  });

  it('should be 503 when the Redis feed is not connected', async () => {
    const get = await serve({ feedConnected: () => false });

    const res = await get('/health');

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'sleeping' });
  });

  it('should be 503 when there is no price yet', async () => {
    const get = await serve({ hasPrice: async () => false });

    expect((await get('/health')).status).toBe(503);
  });

  it('should be 503 when the price lookup fails', async () => {
    const get = await serve({
      hasPrice: async () => {
        throw new Error('database unreachable');
      },
    });

    expect((await get('/health')).status).toBe(503);
  });

  it('should be 503 at the timeout when the price lookup hangs', async () => {
    const get = await serve({ hasPrice: () => new Promise(() => {}) }, 50);
    const started = performance.now();

    const res = await get('/health');

    expect(res.status).toBe(503);
    expect(performance.now() - started).toBeLessThan(1_500);
  });

  it('should let any page read it, and never be cached', async () => {
    const get = await serve();

    const res = await get('/health');

    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('should also answer the path nginx forwards for /ws/health', async () => {
    // `location /ws { proxy_pass http://127.0.0.1:3002/; }` turns /ws/health into //health.
    const get = await serve();

    expect((await get('//health')).status).toBe(200);
  });

  it('should answer 404 for any other plain HTTP path', async () => {
    const get = await serve();

    expect((await get('/anything')).status).toBe(404);
  });
});
