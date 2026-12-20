/**
 * Fractional quantities (QTY_SCALE = 1e8 base units per coin), worked by hand.
 *
 * Market: BTC at 98,000 USD, m 0.5%, seeded fees taker 10 / 1e6 = 0.001%, maker 5 / 1e6 = 0.0005%.
 * Bob rests a short 0.05 @ 98,000 at 10x. Alice lifts it with two buys, 0.02 then 0.03.
 * Then both close at 99,000: Alice (long) gains 50 USD, Bob (short) loses 50 USD.
 *
 * Fees are cut from the position margin at each fill; closing fees come out of the settlement.
 */
import { describe, expect, it } from 'bun:test';
import { Engine, MarketManager, User, UserManager } from '@repo/engine-package';
import { aMarket, anOrder, coins, mmrPct, usd } from '../support';

const START = usd('10000');

function exchange() {
  Engine.reset();
  UserManager.reset();
  MarketManager.reset();
  const users = UserManager.create();
  const markets = MarketManager.create();
  const engine = Engine.create();
  for (const id of ['alice', 'bob']) {
    users.addUser(new User(id));
    users.rampUser(id, START);
  }
  markets.addMarket(
    aMarket().withId('btc').withMarkPrice(usd('98000')).withMmr(mmrPct('0.5')).withFees(10n, 5n, 1_000_000n).build(),
  );
  return { engine, users, markets };
}

function balance(users: UserManager, userId: string) {
  const res = users.getUserEquity(userId) as { data: { available: string; locked: string } };
  return { available: BigInt(res.data.available), locked: BigInt(res.data.locked) };
}

function position(markets: MarketManager, users: UserManager, userId: string) {
  const p = users.getPosition(userId, 'btc');
  if (!p.success) return undefined;
  return markets.getMarket('btc')!.positionsRef.get(p.positionId)!.value;
}

function openFractional() {
  const ex = exchange();
  const { engine } = ex;
  expect(
    engine.placeOrder(
      anOrder().id('bob-ask').by('bob').on('btc').short().limit(usd('98000')).qty(coins('0.05')).leverage(10n).build(),
    ).event,
  ).toBe('ORDER_ACCEPTED');
  const first = engine.placeOrder(
    anOrder().id('alice-1').by('alice').on('btc').long().limit(usd('98000')).qty(coins('0.02')).leverage(10n).build(),
  );
  const second = engine.placeOrder(
    anOrder().id('alice-2').by('alice').on('btc').long().limit(usd('98000')).qty(coins('0.03')).leverage(10n).build(),
  );
  return { ...ex, first, second };
}

describe('Opening 0.05 BTC in two partial fills', () => {
  it('should lock the resting short its margin plus the worst-case fee: 490 + 0.049 USD', () => {
    const { engine, users } = exchange();
    engine.placeOrder(
      anOrder().by('bob').on('btc').short().limit(usd('98000')).qty(coins('0.05')).leverage(10n).build(),
    );
    // notional 98,000 × 0.05 = 4,900; IM 4,900 / 10 = 490; taker fee 4,900 × 0.001% = 0.049
    expect(balance(users, 'bob')).toEqual({ available: START - usd('490.049'), locked: usd('490.049') });
  });

  it('should fill both buys and report the fill in base units', () => {
    const { first, second } = openFractional();
    expect(first.event).toBe('ORDER_FILLED' as never);
    expect(second.event).toBe('ORDER_FILLED' as never);
    expect((first.payload as { filled: string }).filled).toBe('2000000'); // 0.02 × 1e8
    expect((second.payload as { filled: string }).filled).toBe('3000000'); // 0.03 × 1e8
  });

  it('should give Alice a 0.05 long at 98,000 with margin 490 less taker fees 0.0196 + 0.0294', () => {
    const { users, markets } = openFractional();
    const p = position(markets, users, 'alice')!;
    expect(p.side).toBe('LONG');
    expect(p.qty).toBe(coins('0.05'));
    expect(p.avgPrice).toBe(usd('98000'));
    // 196 − 0.0196 + 294 − 0.0294 = 489.951
    expect(p.initialMargin).toBe(usd('489.951'));
    // Lp = (4,900 − 489.951) / (0.05 × 0.995) = 4,410.049 / 0.04975 = 88,644.20100502512… → ceil
    expect(p.liquidationPrice).toBe(8_864_420_100_503n);
  });

  it('should give Bob a 0.05 short with margin 490 less maker fees 0.0098 + 0.0147', () => {
    const { users, markets } = openFractional();
    const p = position(markets, users, 'bob')!;
    expect(p.side).toBe('SHORT');
    expect(p.qty).toBe(coins('0.05'));
    expect(p.initialMargin).toBe(usd('489.9755'));
  });

  it('should move exactly 490 USD from each account into margin and leave nothing locked', () => {
    const { users } = openFractional();
    expect(balance(users, 'alice')).toEqual({ available: usd('9510'), locked: 0n });
    expect(balance(users, 'bob')).toEqual({ available: usd('9510'), locked: 0n });
  });

  it('should collect 0.049 + 0.0245 = 0.0735 USD of fees', () => {
    const { engine } = openFractional();
    expect(engine.getFeesCollected()).toBe(usd('0.0735'));
  });

  it('should show depth in base units while the ask is partly filled', () => {
    const { engine, markets } = exchange();
    engine.placeOrder(
      anOrder().by('bob').on('btc').short().limit(usd('98000')).qty(coins('0.05')).leverage(10n).build(),
    );
    engine.placeOrder(
      anOrder().by('alice').on('btc').long().limit(usd('98000')).qty(coins('0.02')).leverage(10n).build(),
    );
    // 0.05 − 0.02 = 0.03 coin = 3,000,000 base units left at 98,000
    expect(markets.getMarket('btc')!.orderbook.asks.get(usd('98000'))?.totalQty).toBe(coins('0.03'));
  });
});

describe('Closing 0.05 BTC at 99,000', () => {
  function closeAll() {
    const ex = openFractional();
    // Bob rests a buy that closes his short; Alice sells into it, closing her long.
    ex.engine.placeOrder(
      anOrder().id('bob-close').by('bob').on('btc').long().limit(usd('99000')).qty(coins('0.05')).leverage(10n).build(),
    );
    const res = ex.engine.placeOrder(
      anOrder()
        .id('alice-close')
        .by('alice')
        .on('btc')
        .short()
        .limit(usd('99000'))
        .qty(coins('0.05'))
        .leverage(10n)
        .build(),
    );
    return { ...ex, res };
  }

  it('should close both positions', () => {
    const { res, users } = closeAll();
    expect(res.event).toBe('ORDER_FILLED' as never);
    expect(users.getPosition('alice', 'btc').success).toBe(false);
    expect(users.getPosition('bob', 'btc').success).toBe(false);
  });

  it('should pay Alice margin + 50 USD profit − 0.0495 taker fee', () => {
    // exit 99,000 × 0.05 = 4,950; basis 4,900; PnL +50; fee 4,950 × 0.001% = 0.0495
    // 9,510 + 489.951 + 50 − 0.0495 = 10,049.9015
    const { users } = closeAll();
    expect(balance(users, 'alice')).toEqual({ available: usd('10049.9015'), locked: 0n });
  });

  it('should charge Bob the 50 USD loss and the 0.02475 maker fee', () => {
    // 9,510 + 489.9755 − 50 − 0.02475 = 9,949.95075
    const { users } = closeAll();
    expect(balance(users, 'bob')).toEqual({ available: usd('9949.95075'), locked: 0n });
  });

  it('C1: should conserve every unit: accounts + fees = deposits', () => {
    // 10,049.9015 + 9,949.95075 + 0.14775 = 20,000
    const { engine, users } = closeAll();
    expect(engine.getFeesCollected()).toBe(usd('0.14775'));
    const total = balance(users, 'alice').available + balance(users, 'bob').available + engine.getFeesCollected();
    expect(total).toBe(2n * START);
  });
});

describe('Reduce-only trim at a fractional size', () => {
  it('should trim a 0.08 close to the 0.05 held and reserve exactly 0.05', () => {
    const { engine, users, markets } = openFractional();
    engine.placeOrder(
      anOrder().id('trim').by('alice').on('btc').short().limit(usd('120000')).qty(coins('0.08')).leverage(10n).build(),
    );
    const p = position(markets, users, 'alice')!;
    expect(p.reservedQuantity).toBe(coins('0.05'));
    expect(markets.getMarket('btc')!.orderbook.asks.get(usd('120000'))?.totalQty).toBe(coins('0.05'));
  });
});

describe('One base unit', () => {
  it('should trade 0.00000001 BTC at 98,000: notional 0.00098 USD, IM 0.000098 USD', () => {
    const { engine, users, markets } = exchange();
    engine.placeOrder(anOrder().by('bob').on('btc').short().limit(usd('98000')).qty(1n).leverage(10n).build());
    const res = engine.placeOrder(
      anOrder().by('alice').on('btc').long().limit(usd('98000')).qty(1n).leverage(10n).build(),
    );
    expect(res.event).toBe('ORDER_FILLED' as never);
    const p = position(markets, users, 'alice')!;
    expect(p.qty).toBe(1n);
    // IM = 98,000e8 × 1 / (1e8 × 10) = 9,800 units = 0.000098 USD; taker fee ceil(98,000 × 10 / 1e6) = 1 unit
    expect(p.initialMargin).toBe(9_800n - 1n);
  });
});
