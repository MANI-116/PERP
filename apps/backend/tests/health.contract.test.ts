/**
 * Health endpoints for the Waking screen. Each one is 200 only when its service can do real work, and 503
 * otherwise, within 1.5 s:
 *   GET /health/engine:  the engine answered a PING over the Redis stream.
 *   GET /health/account: the database answered SELECT 1.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, engine, startApp } from './support/app';

let app: Awaited<ReturnType<typeof startApp>>;
// A fresh app per test: the engine probe caches an awake answer for a second.
beforeEach(async () => {
  engine.reset();
  db.reset();
  app = await startApp();
});
afterEach(async () => {
  await app.close();
});

async function timed(path: string) {
  const started = performance.now();
  const res = await fetch(app.url(path));
  return { res, ms: performance.now() - started, body: (await res.json()) as { status: string } };
}

describe('GET /health/engine', () => {
  it('should be 200 and awake when the engine answers the PING', async () => {
    engine.replies.PING = { event: 'PING', ok: true };

    const { res, body } = await timed('/health/engine');

    expect(res.status).toBe(200);
    expect(body.status).toBe('awake');
    expect(engine.calls).toEqual([{ type: 'PING', payload: {} }]);
  });

  it('should be 503 when the engine answers something other than an ok PING', async () => {
    engine.replies.PING = { event: 'ORDER_REJECTED', success: false };

    const { res, body } = await timed('/health/engine');

    expect(res.status).toBe(503);
    expect(body.status).toBe('sleeping');
  });

  it('should be 503 when the request could not reach the stream', async () => {
    // putRequest answers null when xAdd fails.
    engine.replies.PING = null;

    const { res } = await timed('/health/engine');

    expect(res.status).toBe(503);
  });

  it('should be 503 within 1.5 s when the engine never answers', async () => {
    engine.replies.PING = new Promise(() => {});

    const { res, ms } = await timed('/health/engine');

    expect(res.status).toBe(503);
    expect(ms).toBeLessThan(1_500);
  });

  it('should not be cached by the browser', async () => {
    engine.replies.PING = { event: 'PING', ok: true };

    const { res } = await timed('/health/engine');

    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});

describe('GET /health/account', () => {
  it('should be 200 and awake when the database answers', async () => {
    const { res, body } = await timed('/health/account');

    expect(res.status).toBe(200);
    expect(body.status).toBe('awake');
  });

  it('should be 503 when the database refuses', async () => {
    db.ping = 'fail';

    const { res, body } = await timed('/health/account');

    expect(res.status).toBe(503);
    expect(body.status).toBe('sleeping');
  });

  it('should be 503 within 1.5 s when the database hangs', async () => {
    db.ping = 'hang';

    const { res, ms } = await timed('/health/account');

    expect(res.status).toBe(503);
    expect(ms).toBeLessThan(1_500);
  });

  it('should never reach the engine', async () => {
    await timed('/health/account');

    expect(engine.calls).toHaveLength(0);
  });
});
