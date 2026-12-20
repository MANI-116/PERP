/**
 * C1 (P): no money is created or destroyed by matching, partial fills, reduce-only trims,
 * flips or liquidation-style market orders, at fractional sizes.
 *
 * Every fill moves the same notional N = ceil(price × qty / QTY_SCALE) from buyer to seller, and
 * each position keeps the notional it opened with (its cost basis). Summed over all fills the
 * transfers are zero, so at every step:
 *
 *   Σ users (available + locked) + Σ positions (initialMargin) + (exchange − exchange₀)
 *     − Σ open positions s·basis  =  deposits
 *
 * (s = +1 long, −1 short: a long has paid its basis, a short has received it.)
 * With every position closed the last term is zero: accounts + exchange = deposits.
 */
import { describe, expect, it } from 'bun:test';
import { Engine, MarketManager, User, UserManager } from '@repo/engine-package';
import { aMarket, anOrder, forAll, mmrPct, randomBigInt, usd, type OrderData } from '../support';

const USERS = ['u1', 'u2', 'u3', 'u4'];
const DEPOSIT = usd('1000000');

function exchange() {
  Engine.reset();
  UserManager.reset();
  MarketManager.reset();
  const users = UserManager.create();
  const markets = MarketManager.create();
  const engine = Engine.create();
  for (const id of USERS) {
    users.addUser(new User(id));
    users.rampUser(id, DEPOSIT);
  }
  markets.addMarket(
    aMarket().withId('btc').withMarkPrice(usd('100')).withMmr(mmrPct('0.5')).withFees(10n, 5n, 10_000n).build(),
  );
  return { engine, users, markets };
}

function ledger(engine: Engine, users: UserManager, markets: MarketManager, exchange0: bigint) {
  let accounts = 0n;
  for (const id of USERS) {
    const res = users.getUserEquity(id) as { data: { available: string; locked: string } };
    accounts += BigInt(res.data.available) + BigInt(res.data.locked);
  }
  let margins = 0n;
  let basis = 0n;
  for (const node of markets.getMarket('btc')!.positionsRef.values()) {
    const p = node.value;
    if (p.state === 'CLOSED') continue;
    margins += p.initialMargin;
    basis += (p.side === 'LONG' ? 1n : -1n) * p.costBasis;
  }
  return accounts + margins + (engine.getExchangeBalance() - exchange0) - basis;
}

function randomOrder(next: () => number, step: number): OrderData {
  const userId = USERS[Math.floor(next() * USERS.length)]!;
  // Prices 95.00 … 105.00 USD in cent steps; sizes 1 base unit … 3 coins.
  const price = usd('95') + randomBigInt(next, 0n, 1000n) * usd('0.01');
  const qty = next() < 0.2 ? randomBigInt(next, 1n, 1000n) : randomBigInt(next, 1n, 300_000_000n);
  const leverage = randomBigInt(next, 1n, 20n);
  const builder = anOrder().id(`o-${step}`).by(userId).on('btc').qty(qty).leverage(leverage);
  if (next() < 0.5) builder.long();
  else builder.short();
  if (next() < 0.15) builder.market();
  else builder.limit(price);
  return builder.build();
}

describe('Conservation of money (C1) at fractional sizes', () => {
  it('should hold the ledger identity after every order', () => {
    forAll(
      606,
      40,
      (next) => Array.from({ length: 60 }, (_, i) => randomOrder(next, i)),
      (orders) => {
        const { engine, users, markets } = exchange();
        const exchange0 = engine.getExchangeBalance();
        const deposits = DEPOSIT * BigInt(USERS.length);
        for (const order of orders) {
          engine.placeOrder(order);
          expect(ledger(engine, users, markets, exchange0)).toBe(deposits);
        }
      },
    );
  });

  it('should return exactly the deposits once every position is closed', () => {
    const { engine, users, markets } = exchange();
    const exchange0 = engine.getExchangeBalance();
    const o = (id: string, user: string, side: 'long' | 'short', price: string, qty: bigint) =>
      engine.placeOrder(anOrder().id(id).by(user).on('btc')[side]().limit(usd(price)).qty(qty).leverage(7n).build());
    // u1 buys 0.37 @ 100.01 from u2, then 0.11 @ 100.07 from u3 (long 0.48 at a blended entry).
    o('a', 'u2', 'short', '100.01', 37_000_000n);
    o('b', 'u1', 'long', '100.01', 37_000_000n);
    o('c', 'u3', 'short', '100.07', 11_000_000n);
    o('d', 'u1', 'long', '100.07', 11_000_000n);
    // u1 sells 0.2 @ 99.93 to u4: a partial close (u1 long 0.28, u4 long 0.2).
    o('e', 'u4', 'long', '99.93', 20_000_000n);
    o('f', 'u1', 'short', '99.93', 20_000_000n);
    // Flatten at 100.03. u1's close rests; u2 buys 0.28 of it (u2 short 0.09 left).
    o('g', 'u1', 'short', '100.03', 28_000_000n);
    o('h', 'u2', 'long', '100.03', 28_000_000n);
    // u4's 0.2 close rests; u2 takes 0.09 and u3 takes 0.11 of it: everyone is flat.
    o('i', 'u4', 'short', '100.03', 20_000_000n);
    o('j', 'u2', 'long', '100.03', 9_000_000n);
    o('k', 'u3', 'long', '100.03', 11_000_000n);

    for (const id of USERS) expect(users.getPosition(id, 'btc').success).toBe(false);
    const accounts = USERS.reduce((sum, id) => {
      const r = users.getUserEquity(id) as { data: { available: string; locked: string } };
      return sum + BigInt(r.data.available) + BigInt(r.data.locked);
    }, 0n);
    expect(accounts + (engine.getExchangeBalance() - exchange0)).toBe(DEPOSIT * BigInt(USERS.length));
    expect(ledger(engine, users, markets, exchange0)).toBe(DEPOSIT * BigInt(USERS.length));
  });
});
