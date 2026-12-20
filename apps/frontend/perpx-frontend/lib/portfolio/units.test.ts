/**
 * Quantity in base units (1 coin = QTY_SCALE = 1e8 units). Prices and money stay USD × 1e8.
 *   notional = price × qty / QTY_SCALE, IM = ceil(notional / leverage), PnL = s·(mark − entry)·qty / QTY_SCALE.
 * Divisions round against the trader (R): margin up, PnL down (towards −∞), a long's Lp up, a short's down.
 */
import { describe, expect, it } from 'bun:test';

import { QTY_SCALE, formatQty, liquidationPriceFor, marginFor, pnlFor } from './units';

const USD = 100_000_000n;
const coins = (n: number) => BigInt(Math.round(n * 1e8)); // test helper: exact for the sizes used here

describe('pnlFor', () => {
  it('should price a fractional long: 0.05 BTC from 100,000 to 98,000 loses 100', () => {
    // (98,000 − 100,000) × 0.05 = −100.
    expect(pnlFor('LONG', 100_000n * USD, 98_000n * USD, coins(0.05))).toBe(-100n * USD);
  });

  it('should price a fractional short: 2.5 ETH from 4,000 to 3,900 gains 250', () => {
    // −(3,900 − 4,000) × 2.5 = +250.
    expect(pnlFor('SHORT', 4_000n * USD, 3_900n * USD, coins(2.5))).toBe(250n * USD);
  });

  it('should round a fractional gain down and a fractional loss further down (R)', () => {
    // 1 base unit, price moves 0.5 USD = 50,000,000 units: exact PnL 50,000,000 × 1 / 1e8 = 0.5 unit.
    // A gain of 0.5 rounds down to 0; a loss of 0.5 rounds down to −1.
    expect(pnlFor('LONG', 100n * USD, 100n * USD + 50_000_000n, 1n)).toBe(0n);
    expect(pnlFor('LONG', 100n * USD, 100n * USD - 50_000_000n, 1n)).toBe(-1n);
  });
});

describe('marginFor', () => {
  it('should take order value over leverage: 0.05 BTC at 100,000 with 10x is 500', () => {
    // notional 100,000 × 0.05 = 5,000; / 10 = 500.
    expect(marginFor(100_000n * USD, coins(0.05), 10n)).toBe(500n * USD);
  });

  it('should round margin up (M1, R)', () => {
    // 1 base unit at 1 USD: notional 1e8 × 1 / 1e8 = 1 unit; / 3 = 0.33 → 1.
    expect(marginFor(1n * USD, 1n, 3n)).toBe(1n);
  });
});

describe('liquidationPriceFor', () => {
  it('should place a fractional long where equity meets maintenance, rounded up (L1, R)', () => {
    // 0.05 BTC long at 100,000, IM 500, mmr 5%: Lp = (5,000 − 500) / (0.05 × 0.95) = 94,736.842105263…
    // Up at 1e-8: 94,736.84210527.
    expect(
      liquidationPriceFor({ side: 'LONG', entry: 100_000n * USD, qty: coins(0.05), initialMargin: 500n * USD, mmr: 50n }),
    ).toBe(9_473_684_210_527n);
  });

  it('should place a fractional short where equity meets maintenance, rounded down (L1, R)', () => {
    // 2.5 ETH short at 4,000, IM 2,000, mmr 5%: Lp = (10,000 + 2,000) / (2.5 × 1.05) = 4,571.428571428…
    // Down at 1e-8: 4,571.42857142.
    expect(
      liquidationPriceFor({ side: 'SHORT', entry: 4_000n * USD, qty: coins(2.5), initialMargin: 2_000n * USD, mmr: 50n }),
    ).toBe(457_142_857_142n);
  });

  it('should keep QTY_SCALE at 1e8, the value @repo/domain will export', () => {
    expect(QTY_SCALE).toBe(100_000_000n);
  });
});

describe('formatQty', () => {
  it.each([
    [5_000_000n, '0.05'],
    [250_000_000n, '2.5'],
    [100_000_000_000n, '1,000'],
    [1n, '0.00000001'],
    [0n, '0'],
  ])('should show %p base units as %p coins', (qty, text) => {
    expect(formatQty(qty)).toBe(text);
  });
});
