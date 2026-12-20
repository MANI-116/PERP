/**
 * Past orders, from GET /orders/:marketId. There is no closed-position history by product decision, so the
 * Portfolio lists orders that are over instead.
 *
 * Order states as the dbPoller writes them (apps/dbPoller/index.ts):
 * - OPEN: resting, nothing filled.
 * - FILLED: partly filled and still resting (the name is the engine's; it is not over).
 * - CLOSED: over. Fully filled (filled = qty), or cancelled or rejected (filled < qty). Cancel and reject are not
 *   told apart in the record, so an unfilled closed order is shown as "Not filled", never as "Cancelled".
 */
import { describe, expect, it } from 'bun:test';

import { pastOrders, toPastOrder, type OrderRecord } from './pastOrders';

const base: OrderRecord = {
  orderId: 'o1',
  marketId: 'btc',
  side: 'LONG',
  type: 'LIMIT',
  qty: '2',
  filled: '2',
  price: '9800000000000',
  state: 'CLOSED',
  createdAt: '2026-12-18T10:00:00.000Z',
};

describe('toPastOrder', () => {
  it('should read a fully filled limit order', () => {
    // 9,800,000,000,000 / 1e8 = 98,000 USD.
    expect(toPastOrder(base)).toEqual({
      id: 'o1',
      marketId: 'btc',
      side: 'LONG',
      type: 'LIMIT',
      qty: 2n,
      filled: 2n,
      price: 9_800_000_000_000n,
      status: 'filled',
      createdAt: new Date('2026-12-18T10:00:00.000Z'),
    });
  });

  it('should call a closed order with part of it filled partly filled', () => {
    expect(toPastOrder({ ...base, filled: '1' })?.status).toBe('partly-filled');
  });

  it('should call a closed order with nothing filled not filled', () => {
    expect(toPastOrder({ ...base, filled: '0' })?.status).toBe('not-filled');
  });

  it('should have no price for a market order sent with price 0', () => {
    expect(toPastOrder({ ...base, type: 'MARKET', price: '0' })?.price).toBeNull();
  });
});

describe('pastOrders', () => {
  it('should keep only closed orders, newest first', () => {
    const records: OrderRecord[] = [
      { ...base, orderId: 'old', createdAt: '2026-12-01T00:00:00.000Z' },
      { ...base, orderId: 'resting', state: 'OPEN', filled: '0' },
      { ...base, orderId: 'part-resting', state: 'FILLED', filled: '1' },
      { ...base, orderId: 'new', createdAt: '2026-12-19T00:00:00.000Z' },
    ];
    expect(pastOrders(records).map((o) => o.id)).toEqual(['new', 'old']);
  });

  it('should skip a record with numbers it cannot read instead of failing the list', () => {
    expect(
      pastOrders([
        { ...base, qty: 'abc' },
        { ...base, orderId: 'ok' },
      ]).map((o) => o.id),
    ).toEqual(['ok']);
  });
});
