/**
 * Pins the engine's real integer units (docs/testing-strategy.md §2).
 * If any of these change, every stored balance, price and rate changes meaning.
 */
import { describe, expect, it } from 'bun:test';
import { Market, MarketManager, Position, User, UserManager } from '@repo/engine-package';
import { PRICE_SCALE, MMR_SCALE, QTY_SCALE } from '@repo/domain';
import { parseCreateOrderPayload } from '../../events/createOrder';
import { rampUser } from '../../events/rampUser';
import { coins, usd } from '../support';

describe('Price unit: USD × 1e8', () => {
  it('should scale an API limit price of 100 USD to 100 × 1e8', () => {
    const parsed = parseCreateOrderPayload({ price: '100', qty: '2', leverage: '10' });
    expect(PRICE_SCALE).toBe(100_000_000n);
    expect(parsed.price).toBe(10_000_000_000n);
    expect(parsed.price).toBe(usd('100'));
  });

  it('should give a market order price 0', () => {
    expect(parseCreateOrderPayload({ price: '0', qty: '1', leverage: '5' }).price).toBe(0n);
  });

});

describe('Quantity unit: base units, coins × QTY_SCALE (1e8)', () => {
  // Unit change (QTY_SCALE 1e8): this test used to pin qty "2" → 2n (unscaled whole coins).
  // The API still sends coins, so "2" keeps its meaning of 2 coins, now held as 2 × 1e8 base units.
  it('should scale an API qty of 2 coins to 2 × 1e8 base units', () => {
    expect(QTY_SCALE).toBe(100_000_000n);
    expect(parseCreateOrderPayload({ price: '100', qty: '2', leverage: '10' }).qty).toBe(200_000_000n);
  });

  it.each([
    ['0.05', 5_000_000n],
    ['0.00000001', 1n],
    ['12.5', 1_250_000_000n],
  ])('should scale an API qty of %s coins to %p base units', (qty, expected) => {
    expect(parseCreateOrderPayload({ price: '100', qty, leverage: '10' }).qty).toBe(expected);
  });

  it.each(['0', '-1', '1e3', '0.000000001', 'abc'])('should refuse to convert qty %p', (qty) => {
    expect(() => parseCreateOrderPayload({ price: '100', qty, leverage: '10' })).toThrow();
  });

  it('should leave notional in USD unchanged for a whole coin: 1 × 100 USD = 100 USD', () => {
    // notional = price × qty / QTY_SCALE = 100e8 × 1e8 / 1e8
    expect((usd('100') * coins('1')) / QTY_SCALE).toBe(usd('100'));
  });
});

describe('Money unit: USD × 1e8', () => {
  it('should credit 25 USD as 25 × 1e8 on onramp', () => {
    // The event module holds the UserManager singleton, so use it (no reset) with a unique user.
    const users = UserManager.create();
    const userId = `units-${crypto.randomUUID()}`;
    users.addUser(new User(userId));
    rampUser({ userId, credit: 25n });
    const equity = users.getUserEquity(userId) as { data: { available: string } };
    expect(BigInt(equity.data.available)).toBe(usd('25'));
  });
});

describe('Maintenance margin unit: per-mille', () => {
  it('should read mmr 5 as 0.5% when pricing liquidation', () => {
    // Long 1 @ 100 USD with 10 USD margin (10x), m = 5 / 1000 = 0.5%:
    // Lp = (E·q − IM) / (q·(1 − m)) = 90 / 0.995 = 90.4522613065… USD
    // = 9_045_226_130.65… units. With m read as 5 / 10_000 it would be 90.045 USD.
    expect(MMR_SCALE).toBe(1000n);
    const p = new Position('u', coins('1'), usd('100'), 'LONG', 5n, usd('100'), usd('10'));
    const lp = Number(p.liquidationPrice) / 1e8;
    expect(lp).toBeGreaterThan(90.452);
    expect(lp).toBeLessThan(90.453);
  });
});

describe('Fee unit: rate / taxationScale', () => {
  function marketWithFees(takerRate: bigint, taxationScale: bigint): Market {
    MarketManager.reset();
    const markets = MarketManager.create();
    markets.addMarket({
      marketId: 'm',
      symbol: 'm',
      markPrice: usd('100'),
      mmr: 5n,
      takerRate,
      makerRate: 0n,
      taxationScale,
    });
    return markets.getMarket('m')!;
  }

  it('should charge 10 / 1_000_000 = 0.001% (the seeded rate): 0.01 USD on 1,000 USD', () => {
    expect(marketWithFees(10n, 1_000_000n).calculatetax(usd('1000'), 'taker')).toBe(usd('0.01'));
  });

  it('should charge 10 / 10_000 = 0.1%: 1 USD on 1,000 USD', () => {
    expect(marketWithFees(10n, 10_000n).calculatetax(usd('1000'), 'taker')).toBe(usd('1'));
  });
});
