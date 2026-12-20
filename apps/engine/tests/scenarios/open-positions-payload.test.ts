/**
 * B2a: every open position says which market it is in, and its effective
 * leverage = entry × qty / initial margin rounded to the nearest whole x, so the UI can label it
 * ("SOL, Long 25x"), price it against the right market, and close it.
 */
import { describe, expect, it } from 'bun:test';
import { Engine, MarketManager, User, UserManager } from '@repo/engine-package';
import { aMarket, anOrder, coins, usd } from '../support';

type Row = { marketId: string; side: string; qty: string; effectiveLeverage: string };

function exchange() {
  Engine.reset();
  UserManager.reset();
  MarketManager.reset();
  const users = UserManager.create();
  const markets = MarketManager.create();
  const engine = Engine.create();
  for (const id of ['alice', 'bob']) {
    users.addUser(new User(id));
    users.rampUser(id, usd('100000'));
  }
  // Zero fees so the initial margin is exactly entry × qty / leverage (qty in base units, / QTY_SCALE).
  markets.addMarket(aMarket().withId('btc').withMarkPrice(usd('100')).withFees(0n, 0n, 10_000n).build());
  markets.addMarket(aMarket().withId('sol').withMarkPrice(usd('20')).withFees(0n, 0n, 10_000n).build());
  return { engine, users };
}

function open(engine: Engine, marketId: string, price: bigint, qty: bigint, leverage: bigint) {
  engine.placeOrder(anOrder().by('bob').on(marketId).short().limit(price).qty(qty).leverage(leverage).build());
  engine.placeOrder(anOrder().by('alice').on(marketId).long().limit(price).qty(qty).leverage(leverage).build());
}

function positionsOf(users: UserManager, userId: string): Row[] {
  const res = users.getPositions(userId) as { data: { positions: Row[] } };
  return res.data.positions;
}

describe('Open positions payload', () => {
  it('should label each position with its market', () => {
    const { engine, users } = exchange();
    open(engine, 'btc', usd('100'), coins('2'), 10n);
    open(engine, 'sol', usd('20'), coins('5'), 5n);

    const byMarket = Object.fromEntries(positionsOf(users, 'alice').map((p) => [p.marketId, p]));
    expect(Object.keys(byMarket).sort()).toEqual(['btc', 'sol']);
    expect(byMarket.btc?.qty).toBe('200000000'); // 2 coins in base units
    expect(byMarket.sol?.qty).toBe('500000000'); // 5 coins in base units
  });

  it.each([
    // entry, qty, leverage → effective leverage
    [usd('100'), coins('2'), 10n, '10'], // IM = 200 / 10 = 20 → 200 / 20 = 10
    // IM = 100 / 3 = 33.33333334 (rounded up, M1) → 100 / 33.33333334 = 2.9999999994 → nearest 3
    [usd('100'), coins('1'), 3n, '3'],
    [usd('100'), coins('4'), 1n, '1'],
    // Fractional: 0.05 @ 100 at 7x: IM = 5 / 7 = 0.71428572 (up) → 5 / 0.71428572 = 6.99999… → nearest 7
    [usd('100'), coins('0.05'), 7n, '7'],
  ])('should report effective leverage for entry %p qty %p at %px as %s', (price, qty, lev, expected) => {
    const { engine, users } = exchange();
    open(engine, 'btc', price, qty, lev);
    expect(positionsOf(users, 'alice')[0]?.effectiveLeverage).toBe(expected);
  });
});
