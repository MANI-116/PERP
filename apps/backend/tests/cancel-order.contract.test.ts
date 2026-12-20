/**
 * B1 / O1: DELETE /order is authenticated, and the engine is told who is asking,
 * taken from the session token and never from the request body.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { engine, startApp, tokenFor } from './support/app';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(() => engine.reset());

function cancel(body: unknown, userId?: string) {
  return fetch(app.url('/order'), {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      ...(userId ? { Cookie: `Authorization=${tokenFor(userId)}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe('DELETE /order', () => {
  it('should reject a request without a session and never reach the engine', async () => {
    const res = await cancel({ orderId: 'o1', marketId: 'market-1' });
    expect(res.ok).toBe(false);
    expect(engine.calls).toHaveLength(0);
  });

  it('should send the session user as the requester', async () => {
    const res = await cancel({ orderId: 'o1', marketId: 'market-1' }, 'alice');
    expect(res.status).toBe(200);
    expect(engine.calls).toEqual([
      { type: 'DELETE_ORDER', payload: { orderId: 'o1', marketId: 'market-1', userId: 'alice' } },
    ]);
  });

  it('should ignore a userId smuggled in the body', async () => {
    await cancel({ orderId: 'o1', marketId: 'market-1', userId: 'victim' }, 'mallory');
    expect(engine.calls[0]?.payload.userId).toBe('mallory');
  });

  it('should reject an invalid body with 400 and never reach the engine', async () => {
    const res = await cancel({ orderId: '' }, 'alice');
    expect(res.status).toBe(400);
    expect(engine.calls).toHaveLength(0);
  });

  it("should return 400 with the engine's reason when the cancel is refused", async () => {
    engine.reply = { success: false, error: 'not the owner of this order' };
    const res = await cancel({ orderId: 'o1', marketId: 'market-1' }, 'mallory');
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('not the owner of this order');
  });
});
