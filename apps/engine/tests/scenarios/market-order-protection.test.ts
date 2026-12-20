/**
 * Market orders lock margin for an estimated price: best opposite price plus
 * 5% slippage. Two domain rules follow:
 *
 *  1. Price protection: a market order must not fill beyond the price its
 *     margin was locked for. Otherwise the locked margin cannot cover the
 *     fills (the engine threw "locked balance logic got skewed").
 *  2. Immediate-or-cancel: a market order never rests on the book, so once it
 *     has matched, nothing may stay locked for it.
 */
import { describe, expect, it } from 'bun:test';
import { Engine, MarketManager, User, UserManager } from '@repo/engine-package';
import { aMarket, anOrder, coins, usd } from '../support';

function exchange() {
  Engine.reset();
  UserManager.reset();
  MarketManager.reset();
  const users = UserManager.create();
  const markets = MarketManager.create();
  const engine = Engine.create();
  for (const id of ['maker', 'taker']) {
    users.addUser(new User(id));
    users.rampUser(id, usd('10000'));
  }
  markets.addMarket(aMarket().withId('btc').withMarkPrice(usd('80')).withFees(10n, 5n, 10_000n).build());
  return { engine, users, markets };
}

function ask(engine: Engine, orderId: string, qty: bigint, price: bigint) {
  const res = engine.placeOrder(anOrder().id(orderId).by('maker').on('btc').short().limit(price).qty(qty).build());
  expect(res.event).toBe('ORDER_ACCEPTED');
}

function marketBuy(engine: Engine, qty: bigint) {
  return engine.placeOrder(anOrder().id('t1').by('taker').on('btc').long().market().qty(qty).leverage(10n).build());
}

function lockedOf(users: UserManager, userId: string): bigint {
  const res = users.getUserEquity(userId) as { data: { locked: string } };
  return BigInt(res.data.locked);
}

function takerPosition(users: UserManager) {
  const res = users.getPositions('taker') as { data: { positions: { qty: string; avgPrice: string }[] } };
  return res.data.positions[0];
}

describe('Market order price protection', () => {
  it('should fill only up to the protected price and leave deeper levels on the book', () => {
    const { engine, users, markets } = exchange();
    ask(engine, 'a80', coins('5'), usd('80'));
    ask(engine, 'a90', coins('5'), usd('90'));

    // Protection = 80 + 80 × 5% = 84, so the 90 level is out of reach.
    const res = marketBuy(engine, coins('10'));

    expect(res.event).toBe('ORDER_FILLED_PARTIALLY' as never);
    expect(takerPosition(users)?.qty).toBe(coins('5').toString()); // base units
    expect(takerPosition(users)?.avgPrice).toBe(usd('80').toString());
    expect(markets.getMarket('btc')!.orderbook.asks.get(usd('90'))?.totalQty).toBe(coins('5'));
  });

  it('should sweep several levels inside the protected price at the weighted average entry', () => {
    const { engine, users } = exchange();
    ask(engine, 'a80', coins('5'), usd('80'));
    ask(engine, 'a82', coins('5'), usd('82'));

    // Both levels are ≤ 84. Entry = (5 × 80 + 5 × 82) / 10 = 81.
    const res = marketBuy(engine, coins('10'));

    expect(res.event).toBe('ORDER_FILLED' as never);
    expect(takerPosition(users)?.qty).toBe(coins('10').toString()); // base units
    expect(takerPosition(users)?.avgPrice).toBe(usd('81').toString());
  });
});

describe('Market order is immediate-or-cancel', () => {
  it('should leave nothing locked after a partial fill', () => {
    const { engine, users } = exchange();
    ask(engine, 'a80', coins('5'), usd('80'));
    ask(engine, 'a90', coins('5'), usd('90'));

    marketBuy(engine, coins('10'));

    expect(lockedOf(users, 'taker')).toBe(0n);
  });

  it('should leave nothing locked after a full fill', () => {
    const { engine, users } = exchange();
    ask(engine, 'a80', coins('10'), usd('80'));

    marketBuy(engine, coins('10'));

    expect(lockedOf(users, 'taker')).toBe(0n);
  });
});
