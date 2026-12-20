/**
 * Crash simulator (docs/testing-strategy.md, invariants L1, L6, P1, R).
 * Every expected value is worked out by hand in the comment beside it. Engine units: prices and money are
 * USD × 1e8, quantity is base units (1 coin = 1e8), mmr is per-mille, a move is in basis points (1% = 100 bps).
 *
 * The positions below use margins chosen so the liquidation price is exact, with mmr 50‰ = 5%:
 *   long  E 100, q 1, IM 24: Lp = (E·q − IM) / (q·(1 − m)) = (100 − 24) / 0.95 = 76 / 0.95 = 80 exactly.
 *   short E 100, q 1, IM 26: Lp = (E·q + IM) / (q·(1 + m)) = (100 + 26) / 1.05 = 126 / 1.05 = 120 exactly.
 * Check (L1): long at 80, equity 24 + (80 − 100) = 4 = 5% × 80. Short at 120, equity 26 − 20 = 6 = 5% × 120.
 */
import { describe, expect, it } from 'bun:test';

import { movedPrice, simulateCrash, simulatePosition, type CrashPosition } from './crash';

const USD = 100_000_000n;
/** One coin in base units. */
const COIN = 100_000_000n;

const long: CrashPosition = {
  id: 'long-1',
  marketId: 'btc',
  side: 'LONG',
  qty: COIN,
  entry: 100n * USD,
  initialMargin: 24n * USD,
  liquidationPrice: 80n * USD,
  mark: 100n * USD,
};

const short: CrashPosition = {
  id: 'short-1',
  marketId: 'eth',
  side: 'SHORT',
  qty: COIN,
  entry: 100n * USD,
  initialMargin: 26n * USD,
  liquidationPrice: 120n * USD,
  mark: 100n * USD,
};

describe('movedPrice', () => {
  it('should apply a percentage move to the mark price', () => {
    // −8% of 100 = 92; +12.5% of 100 = 112.5.
    expect(movedPrice('LONG', 100n * USD, -800n)).toBe(92n * USD);
    expect(movedPrice('SHORT', 100n * USD, 1_250n)).toBe(11_250_000_000n);
  });

  it('should round a long down and a short up, against the trader (R)', () => {
    // 100.00000001 × (1 − 0.005) = 10,000,000,001 × 9,950 / 10,000 = 9,950,000,000.995 units.
    // A long sees the lower price, 9,950,000,000; a short the higher one, 9,950,000,001.
    expect(movedPrice('LONG', 10_000_000_001n, -50n)).toBe(9_950_000_000n);
    expect(movedPrice('SHORT', 10_000_000_001n, -50n)).toBe(9_950_000_001n);
  });

  it('should not go below zero when prices fall 100%', () => {
    expect(movedPrice('LONG', 100n * USD, -10_000n)).toBe(0n);
  });

  it('should reject a fall of more than 100%', () => {
    expect(() => movedPrice('LONG', 100n * USD, -10_001n)).toThrow();
  });
});

describe('simulatePosition', () => {
  it('should change nothing when the move is 0%', () => {
    // Price stays 100 = entry, so PnL 0 and equity = margin 24.
    const out = simulatePosition(long, 0n);
    expect(out.price).toBe(100n * USD);
    expect(out.pnl).toBe(0n);
    expect(out.equity).toBe(24n * USD);
    expect(out.liquidated).toBe(false);
  });

  it('should show a gain on a long when prices rise', () => {
    // +10%: 110. PnL = (110 − 100) × 1 = +10. Equity 24 + 10 = 34.
    const out = simulatePosition(long, 1_000n);
    expect(out.pnl).toBe(10n * USD);
    expect(out.equity).toBe(34n * USD);
    expect(out.liquidated).toBe(false);
  });

  it('should show a gain on a short when prices fall', () => {
    // −10%: 90. PnL = −(90 − 100) × 1 = +10. Equity 26 + 10 = 36.
    const out = simulatePosition(short, -1_000n);
    expect(out.pnl).toBe(10n * USD);
    expect(out.equity).toBe(36n * USD);
    expect(out.liquidated).toBe(false);
  });

  it('should liquidate a long when the move reaches the liquidation price exactly (L6)', () => {
    // −20%: 80 = Lp. The engine closes a long when P ≤ Lp. Equity 24 − 20 = 4, which the close gives back.
    const out = simulatePosition(long, -2_000n);
    expect(out.price).toBe(80n * USD);
    expect(out.liquidated).toBe(true);
    expect(out.pnl).toBe(-20n * USD);
    expect(out.equity).toBe(4n * USD);
    expect(out.returned).toBe(4n * USD);
    expect(out.shortfall).toBe(0n);
  });

  it('should keep a long open one tick above its liquidation price (L6)', () => {
    // 80.00000001 > Lp 80, so not yet.
    const out = simulatePosition({ ...long, mark: 80n * USD + 1n }, 0n);
    expect(out.liquidated).toBe(false);
  });

  it('should liquidate a short when the move reaches the liquidation price exactly (L6)', () => {
    // +20%: 120 = Lp. The engine closes a short when P ≥ Lp. Equity 26 − 20 = 6.
    const out = simulatePosition(short, 2_000n);
    expect(out.price).toBe(120n * USD);
    expect(out.liquidated).toBe(true);
    expect(out.returned).toBe(6n * USD);
  });

  it('should keep a short open one tick below its liquidation price (L6)', () => {
    // 119.99999999 < Lp 120.
    const out = simulatePosition({ ...short, mark: 120n * USD - 1n }, 0n);
    expect(out.liquidated).toBe(false);
  });

  it('should report the loss beyond the margin when prices gap past liquidation', () => {
    // −30%: 70. PnL −30, equity 24 − 30 = −6. The trader gets nothing back; 6 is a shortfall someone must cover.
    const out = simulatePosition(long, -3_000n);
    expect(out.liquidated).toBe(true);
    expect(out.equity).toBe(-6n * USD);
    expect(out.returned).toBe(0n);
    expect(out.shortfall).toBe(6n * USD);
  });

  it('should handle a fractional position: 0.05 BTC long at 100,000, 10x', () => {
    // IM 5,000 / 10 = 500. Lp = (5,000 − 500) / (0.05 × 0.95) = 94,736.84210527 (lib/portfolio/units.test.ts).
    const small: CrashPosition = {
      ...long,
      qty: 5_000_000n,
      entry: 100_000n * USD,
      mark: 100_000n * USD,
      initialMargin: 500n * USD,
      liquidationPrice: 9_473_684_210_527n,
    };
    // −5%: 95,000 > Lp, open. PnL (95,000 − 100,000) × 0.05 = −250, equity 250.
    expect(simulatePosition(small, -500n)).toMatchObject({ liquidated: false, pnl: -250n * USD, equity: 250n * USD });
    // −6%: 94,000 ≤ Lp, liquidated. PnL −6,000 × 0.05 = −300, equity 200, all paid back.
    expect(simulatePosition(small, -600n)).toMatchObject({ liquidated: true, returned: 200n * USD, shortfall: 0n });
  });

  it('should use the rounded-against-the-trader price for liquidation (R)', () => {
    // Mark 119.40298507 (11,940,298,507 units), move +0.5%:
    //   11,940,298,507 × 10,050 / 10,000 = 119,999,999,995,350 / 10,000 = 11,999,999,999.535 units.
    // A short rounds up to 12,000,000,000 = 120 = its Lp, so it is liquidated: the simulator never calls a
    // position safe on a rounding fraction. A long at the same mark and move rounds down to 11,999,999,999.
    const mark = 11_940_298_507n;
    expect(simulatePosition({ ...short, mark }, 50n).price).toBe(120n * USD);
    expect(simulatePosition({ ...short, mark }, 50n).liquidated).toBe(true);
    expect(simulatePosition({ ...long, liquidationPrice: 0n, mark }, 50n).price).toBe(12_000_000_000n - 1n);
  });
});

describe('simulateCrash', () => {
  const account = { available: 1_000n * USD, locked: 50n * USD, positions: [long, short] };

  it('should value the account before the move as cash plus margin plus PnL', () => {
    // 1,000 available + 50 held for orders + (24 + 0) + (26 + 0) = 1,100.
    const result = simulateCrash(account, { all: 0n });
    expect(result.valueBefore).toBe(1_100n * USD);
    expect(result.valueAfter).toBe(1_100n * USD);
    expect(result.liquidated).toEqual([]);
  });

  it('should add up every position after a move of all markets', () => {
    // −25%: price 75 for both.
    //   long:  PnL −25, equity −1 → liquidated, returns 0, shortfall 1.
    //   short: PnL +25, equity 51 → open.
    // After: 1,000 + 50 + 0 + 51 = 1,101. Shortfall 1.
    const result = simulateCrash(account, { all: -2_500n });
    expect(result.valueAfter).toBe(1_101n * USD);
    expect(result.liquidated).toEqual(['long-1']);
    expect(result.shortfall).toBe(1n * USD);
    expect(result.change).toBe(1n * USD);
  });

  it('should move each market by its own amount when given one', () => {
    // btc −10% → long at 90: PnL −10, equity 14. eth +20% → short at 120 = Lp: liquidated, returns 6.
    // After: 1,000 + 50 + 14 + 6 = 1,070. Change from 1,100: −30.
    const result = simulateCrash(account, { all: 0n, byMarket: { btc: -1_000n, eth: 2_000n } });
    expect(result.outcomes.map((o) => o.price)).toEqual([90n * USD, 120n * USD]);
    expect(result.liquidated).toEqual(['short-1']);
    expect(result.valueAfter).toBe(1_070n * USD);
    expect(result.change).toBe(-30n * USD);
  });

  it('should value an account with no positions as its cash', () => {
    const result = simulateCrash({ available: 5n * USD, locked: 0n, positions: [] }, { all: -1_500n });
    expect(result.valueBefore).toBe(5n * USD);
    expect(result.valueAfter).toBe(5n * USD);
  });
});
