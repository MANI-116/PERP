/**
 * B1: POST /admin/market requires the x-admin-token header to match ADMIN_TOKEN.
 * With ADMIN_TOKEN unset it fails closed.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { db, engine, startApp } from './support/app';

const market = {
  name: 'BTC-PERP',
  symbol: 'BTC-PERP',
  slug: 'btc-perp',
  scale: '1000000',
  markPrice: '65000000000',
  takerRate: '10',
  makerRate: '5',
  mmr: '5',
};

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(() => {
  engine.reset();
  db.reset();
  process.env.ADMIN_TOKEN = 'correct-admin-token';
});

function createMarket(token?: string) {
  return fetch(app.url('/admin/market'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'x-admin-token': token } : {}) },
    body: JSON.stringify(market),
  });
}

describe('POST /admin/market', () => {
  it('should reject a request without a token', async () => {
    const res = await createMarket();
    expect(res.status).toBe(401);
    expect(db.createdMarkets).toHaveLength(0);
    expect(engine.calls).toHaveLength(0);
  });

  it('should reject a wrong token', async () => {
    expect((await createMarket('wrong-token')).status).toBe(401);
    expect(db.createdMarkets).toHaveLength(0);
  });

  it('should fail closed when ADMIN_TOKEN is not configured', async () => {
    delete process.env.ADMIN_TOKEN;
    expect((await createMarket('anything')).status).toBe(503);
    expect(db.createdMarkets).toHaveLength(0);
  });

  it('should create the market and register it with the engine for the right token', async () => {
    const res = await createMarket('correct-admin-token');
    expect(res.status).toBe(200);
    expect(db.createdMarkets).toHaveLength(1);
    expect(engine.calls).toEqual([{ type: 'CREATE_MARKET', payload: { marketId: 'market-1' } }]);
  });
});
