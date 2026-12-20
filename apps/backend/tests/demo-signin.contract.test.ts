/**
 * POST /signin/demo: the one-click test account. Each call makes a fresh user with a random username and a
 * random password nobody ever sees, registers it with the engine, credits it with test USDC through the
 * same RAMP_USER path as /onramp, and signs it in with an `isDemo` session. Rate-limited per client.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import jwt from 'jsonwebtoken';
import { db, engine, startApp } from './support/app';
import { DEMO_CREDIT_USDC } from '../src/handlers/demo';

let app: Awaited<ReturnType<typeof startApp>>;
beforeEach(async () => {
  engine.reset();
  db.reset();
  app = await startApp();
});
afterEach(async () => {
  await app.close();
});

function openDemo(clientIp = '203.0.113.7') {
  return fetch(app.url('/signin/demo'), { method: 'POST', headers: { 'fly-client-ip': clientIp } });
}

function sessionFrom(res: Response) {
  const cookie = res.headers.get('set-cookie') ?? '';
  const token = /Authorization=([^;]+)/.exec(cookie)?.[1];
  if (!token) throw new Error(`no session cookie in: ${cookie}`);
  return { cookie, claims: jwt.verify(token, process.env.JWT_PASS!) as Record<string, unknown> };
}

describe('POST /signin/demo', () => {
  it('should credit 25,000 test USDC', () => {
    expect(DEMO_CREDIT_USDC).toBe(25_000n);
  });

  it('should create a user, register it with the engine, then credit it', async () => {
    const res = await openDemo();

    expect(res.status).toBe(201);
    expect(db.users).toHaveLength(1);
    const userId = db.users[0]!.userId;
    // RAMP_USER credit is whole USD; the engine scales it by 1e8.
    expect(engine.calls).toEqual([
      { type: 'CREATE_USER', payload: { userId } },
      { type: 'RAMP_USER', payload: { userId, credit: 25_000n } },
    ]);
  });

  it('should sign the new user in with an isDemo session', async () => {
    const res = await openDemo();

    const { cookie, claims } = sessionFrom(res);
    expect(claims.userId).toBe(db.users[0]!.userId);
    expect(claims.username).toBe(db.users[0]!.username);
    expect(claims.isDemo).toBe(true);
    expect(cookie).toContain('HttpOnly');
  });

  it('should answer with the account but never a password or token', async () => {
    const res = await openDemo();

    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toEqual({
      message: 'test account ready',
      userId: db.users[0]!.userId,
      username: db.users[0]!.username,
      name: 'Test trader',
      isDemo: true,
    });
  });

  it('should store only a hash of a random password', async () => {
    await openDemo();
    await openDemo('203.0.113.8');

    const [a, b] = db.users;
    expect(a!.password.startsWith('$argon2')).toBe(true);
    expect(a!.password).not.toBe(b!.password);
  });

  it('should give every test account its own random username', async () => {
    await openDemo();
    await openDemo();

    const [a, b] = db.users;
    expect(a!.username).toMatch(/^demo-[0-9a-f]{12}$/);
    expect(a!.username).not.toBe(b!.username);
  });

  it('should answer 503 and remove the half-made user when the engine refuses it', async () => {
    engine.replies.CREATE_USER = { event: 'CREATE_USER', success: false, error: 'user found' };

    const res = await openDemo();

    expect(res.status).toBe(503);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(db.deletedUserIds).toHaveLength(1);
    expect(engine.calls.map((c) => c.type)).toEqual(['CREATE_USER']);
  });

  it('should answer 503 without a session when the engine does not answer', async () => {
    // putRequest rejects after its timeout when the engine is asleep.
    engine.replies.CREATE_USER = { then: (_: unknown, reject: (e: unknown) => void) => reject('timed out') };

    const res = await openDemo();

    expect(res.status).toBe(503);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(db.users).toHaveLength(0);
  });

  it('should answer 503 without a session when the credit fails', async () => {
    engine.replies.RAMP_USER = { event: 'RAMP_USER', success: false, message: 'user not found' };

    const res = await openDemo();

    expect(res.status).toBe(503);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('should refuse a sixth test account from the same client within ten minutes', async () => {
    for (let i = 0; i < 5; i++) expect((await openDemo()).status).toBe(201);

    const res = await openDemo();

    expect(res.status).toBe(429);
    expect(db.users).toHaveLength(5);
  });

  it('should still serve another client when one has hit its limit', async () => {
    for (let i = 0; i < 5; i++) await openDemo('198.51.100.1');

    expect((await openDemo('198.51.100.2')).status).toBe(201);
  });
});
