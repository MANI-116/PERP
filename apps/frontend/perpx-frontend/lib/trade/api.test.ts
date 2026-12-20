/**
 * Which orders belong in Open orders: a limit order with quantity still waiting on the book. A market order is
 * immediate-or-cancel, so it never waits (docs/known-issues.md, behaviour changes).
 */
import { describe, expect, it } from 'bun:test';

import { isWaitingOrder, orderBody, type OpenOrder } from './api';

const order = (overrides: Partial<OpenOrder>): OpenOrder => ({
  orderId: 'o1',
  marketId: 'btc',
  side: 'LONG',
  type: 'LIMIT',
  qty: '3',
  filled: '0',
  price: '9800000000000',
  state: 'OPEN',
  ...overrides,
});

describe('isWaitingOrder', () => {
  it('should keep a limit order that has not filled', () => {
    expect(isWaitingOrder(order({}))).toBe(true);
  });

  it('should keep a limit order with 1 of 3 filled, because 2 still wait', () => {
    expect(isWaitingOrder(order({ filled: '1' }))).toBe(true);
  });

  it('should drop a limit order once every unit has filled', () => {
    expect(isWaitingOrder(order({ filled: '3', state: 'FILLED' }))).toBe(false);
  });

  it('should drop a market order, which never rests on the book', () => {
    expect(isWaitingOrder(order({ type: 'MARKET', filled: '1', state: 'FILLED' }))).toBe(false);
  });

  it('should drop a cancelled order', () => {
    expect(isWaitingOrder(order({ state: 'CANCELLED' }))).toBe(false);
  });
});

describe('orderBody', () => {
  it('should send a limit order with the exact coin quantity and the whole-dollar price', () => {
    // 5,000,000 base units = 0.05 coin.
    expect(
      orderBody({ marketId: 'btc', side: 'LONG', type: 'LIMIT', leverage: 10n, qty: 5_000_000n, priceUsd: 98_000n }),
    ).toEqual({ type: 'LIMIT', marketId: 'btc', side: 'LONG', leverage: '10', qty: '0.05', price: '98000' });
  });

  it('should send price "0" for a market order', () => {
    expect(
      orderBody({ marketId: 'btc', side: 'SHORT', type: 'MARKET', leverage: 2n, qty: 150_000_000n, priceUsd: 98_000n }),
    ).toEqual({ type: 'MARKET', marketId: 'btc', side: 'SHORT', leverage: '2', qty: '1.5', price: '0' });
  });
});
