/**
 * Quantity-scaled money maths (docs/testing-strategy.md, M1, L1, P1, R). One coin is QTY_SCALE = 1e8 base units, so
 * order value = price × qty / 1e8. Expected values are worked out by hand beside each case.
 */
import { describe, expect, it } from 'bun:test';

import { liquidationFor, marginFor, notionalOf, pnlFor, QTY_SCALE } from './units';

const USD = 100_000_000n;
const COIN = QTY_SCALE;

describe('notionalOf', () => {
  it('should value 0.05 BTC at 98,000 as 4,900 USD', () => {
    // 98,000 × 0.05 = 4,900.
    expect(notionalOf(98_000n * USD, 5_000_000n)).toBe(4_900n * USD);
  });

  it('should round a value below one engine unit up, as the engine does (N = ceil(P·q/S))', () => {
    // 98,765.43210001 × 0.00000001 = 0.000987654321… USD = 98,765.43… units → 98,766.
    expect(notionalOf(9_876_543_210_001n, 1n)).toBe(98_766n);
  });
});

describe('marginFor', () => {
  it('should be order value / leverage: 0.05 BTC at 98,000 and 10x pays 490 USD (M1)', () => {
    expect(marginFor(98_000n * USD, 5_000_000n, 10n)).toBe(490n * USD);
  });

  it('should round up (M1, R)', () => {
    // 1 coin × 100.00000001 / 3 = 3,333,333,333.67 units → 3,333,333,334.
    expect(marginFor(10_000_000_001n, COIN, 3n)).toBe(3_333_333_334n);
  });
});

describe('liquidationFor', () => {
  it('should solve equity = maintenance for a long of 0.05 BTC, rounded up (L1, R)', () => {
    // E 98,000, q 0.05, IM 490, m 5%: Lp = (4,900 − 490) / (0.05 × 0.95) = 4,410 / 0.0475 = 92,842.105263157…
    // Up at 1e-8: 92,842.10526316.
    expect(
      liquidationFor({ side: 'LONG', entry: 98_000n * USD, qty: 5_000_000n, initialMargin: 490n * USD, mmr: 50n }),
    ).toBe(9_284_210_526_316n);
  });

  it('should solve equity = maintenance for a short of 0.05 BTC, rounded down (L1, R)', () => {
    // Lp = (4,900 + 490) / (0.05 × 1.05) = 5,390 / 0.0525 = 102,666.666666666… → down 102,666.66666666.
    expect(
      liquidationFor({ side: 'SHORT', entry: 98_000n * USD, qty: 5_000_000n, initialMargin: 490n * USD, mmr: 50n }),
    ).toBe(10_266_666_666_666n);
  });
});

describe('pnlFor', () => {
  it('should be −500 USD for a 50-coin long from 100 to 90 (P1)', () => {
    // (90 − 100) × 50 = −500.
    expect(pnlFor({ side: 'LONG', entry: 100n * USD, mark: 90n * USD, qty: 50n * COIN })).toBe(-500n * USD);
  });

  it('should be +4.90 USD for a 0.05 BTC short when the price falls 98 USD (P1)', () => {
    // −1 × (97,902 − 98,000) × 0.05 = +4.90.
    expect(pnlFor({ side: 'SHORT', entry: 98_000n * USD, mark: 97_902n * USD, qty: 5_000_000n })).toBe(490_000_000n);
  });

  it('should round a fraction of an engine unit against the trader (R)', () => {
    // Long 1 base unit, mark 1 unit below entry: −1 × 1 / 1e8 = −0.00000001 units → floor −1.
    expect(pnlFor({ side: 'LONG', entry: 100n * USD, mark: 100n * USD - 1n, qty: 1n })).toBe(-1n);
    // One unit above: +1 / 1e8 → floor 0.
    expect(pnlFor({ side: 'LONG', entry: 100n * USD, mark: 100n * USD + 1n, qty: 1n })).toBe(0n);
  });
});
