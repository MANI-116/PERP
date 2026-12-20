import { describe, expect, it } from 'bun:test';
import { closeBasis, realizedPnl, unrealizedPnl } from './pnl';
import { fee } from './fees';
import { notional } from './qty';
import { coins, forAll, randomBigInt, usd } from './testing';

describe('unrealizedPnl (P1): s·(P − E)·q / QTY_SCALE, rounded down (against the trader)', () => {
  it.each([
    ['LONG', usd('100'), usd('110'), coins('2'), usd('20')], // +10 × 2
    ['SHORT', usd('100'), usd('110'), coins('2'), usd('-20')], // −10 × 2
    ['LONG', usd('3420'), usd('3386.4'), coins('12'), usd('-403.2')], // −33.6 × 12
    ['SHORT', usd('3420'), usd('3386.4'), coins('12'), usd('403.2')],
    ['LONG', usd('100'), usd('100'), coins('5'), 0n],
    // Fractional: long 0.05 BTC 98,000 → 99,000: +1,000 × 0.05 = +50
    ['LONG', usd('98000'), usd('99000'), coins('0.05'), usd('50')],
    // Short 0.3 ETH 3,420.5 → 3,400: +20.5 × 0.3 = +6.15
    ['SHORT', usd('3420.5'), usd('3400'), coins('0.3'), usd('6.15')],
    // Rounding: 3 base units, mark 1e-8 USD above entry. Exact PnL = ±3e-16 USD = ±0.00000003 units.
    //   long  +0.00000003 → floor → 0   (a gain below one unit is not paid)
    //   short −0.00000003 → floor → −1  (a loss below one unit costs a whole unit)
    ['LONG', usd('100'), usd('100') + 1n, 3n, 0n],
    ['SHORT', usd('100'), usd('100') + 1n, 3n, -1n],
  ] as const)('%s entry %p mark %p qty %p → %p', (side, entry, mark, qty, expected) => {
    expect(unrealizedPnl({ side, entry, mark, qty })).toBe(expected);
  });
});

describe('closeBasis (P2): the entry notional released when closing part of a position', () => {
  it.each([
    // 0.05 BTC opened for 4,900 USD; closing 0.02 releases 4,900 × 0.02 / 0.05 = 1,960 exactly
    ['LONG', usd('4900'), coins('0.05'), coins('0.02'), usd('1960')],
    ['SHORT', usd('4900'), coins('0.05'), coins('0.02'), usd('1960')],
    // Closing everything releases the whole basis, whatever the rounding
    ['LONG', 10n, 3n, 3n, 10n],
    ['SHORT', 10n, 3n, 3n, 10n],
    // 10 units of basis over 3 base units, close 1: exact 3.33… units.
    // Long PnL = exit − basis, so the long releases MORE basis (ceil → 4): rounds against the long.
    // Short PnL = basis − exit, so the short releases LESS basis (floor → 3): rounds against the short.
    ['LONG', 10n, 3n, 1n, 4n],
    ['SHORT', 10n, 3n, 1n, 3n],
  ] as const)('%s basis %p qty %p closing %p → %p', (side, basis, qty, closeQty, expected) => {
    expect(closeBasis({ side, basis, qty, closeQty })).toBe(expected);
  });

  it('should reject closing more than the position', () => {
    expect(() => closeBasis({ side: 'LONG', basis: 10n, qty: 3n, closeQty: 4n })).toThrow();
  });
});

describe('realizedPnl (P2): s·(exit notional − released basis)', () => {
  it('should pay a long +20 USD for closing 0.02 BTC bought at 98,000 and sold at 99,000', () => {
    // basis 98,000 × 0.02 = 1,960; exit 99,000 × 0.02 = 1,980; PnL = +20
    const exit = notional(usd('99000'), coins('0.02'));
    expect(exit).toBe(usd('1980'));
    expect(realizedPnl({ side: 'LONG', basis: usd('1960'), exitNotional: exit })).toBe(usd('20'));
  });

  it('should charge a short −20 USD for the same move', () => {
    expect(realizedPnl({ side: 'SHORT', basis: usd('1960'), exitNotional: usd('1980') })).toBe(usd('-20'));
  });

  it('C1: two sides of the same fills realize exactly opposite PnL (no unit created or lost)', () => {
    // Long and short were opened by one fill (same basis) and are closed by one fill (same exit notional).
    forAll(
      505,
      1000,
      (next) => ({
        entry: randomBigInt(next, 1n, usd('150000')),
        exit: randomBigInt(next, 1n, usd('150000')),
        qty: randomBigInt(next, 1n, coins('1000')),
      }),
      ({ entry, exit, qty }) => {
        const basis = notional(entry, qty);
        const exitNotional = notional(exit, qty);
        const long = realizedPnl({ side: 'LONG', basis, exitNotional });
        const short = realizedPnl({ side: 'SHORT', basis, exitNotional });
        expect(long + short).toBe(0n);
      },
    );
  });
});

describe('fee (F1, F2)', () => {
  it.each([
    [usd('1000'), 10n, 10_000n, usd('1')], // 0.1% of 1,000
    [usd('1000'), 5n, 10_000n, usd('0.5')], // 0.05%
    [usd('1000'), 10n, 1_000_000n, usd('0.01')], // 0.001% (seeded rate)
    [1n, 1n, 10_000n, 1n], // 1 × 1 / 10,000 = 0.0001 unit → round up to 1 (F2)
    [0n, 10n, 10_000n, 0n],
    // 0.05 BTC at 98,000 = 4,900 notional; seeded taker 10 / 1e6 = 0.001% → 0.049 USD
    [usd('4900'), 10n, 1_000_000n, usd('0.049')],
    // Partial fills 0.02 (1,960) and 0.03 (2,940): 0.0196 + 0.0294 = 0.049, the same total
    [usd('1960'), 10n, 1_000_000n, usd('0.0196')],
    [usd('2940'), 10n, 1_000_000n, usd('0.0294')],
    // at 0.1% taker: 4.9 USD
    [usd('4900'), 10n, 10_000n, usd('4.9')],
  ])('notional %p at %p / %p → %p', (notionalAmount, rate, scale, expected) => {
    expect(fee(notionalAmount, rate, scale)).toBe(expected);
  });

  it('should never be negative', () => {
    expect(() => fee(-1n, 10n, 10_000n)).toThrow();
    expect(() => fee(1n, -1n, 10_000n)).toThrow();
  });
});
