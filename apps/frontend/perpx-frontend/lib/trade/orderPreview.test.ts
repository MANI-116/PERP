/**
 * Order card and position maths (docs/testing-strategy.md, invariants L1–L5, M1–M2, P1, F1–F2, R, U1).
 * Every expected value is worked out by hand in the comment beside it; nothing here calls the code to get an
 * expected value. Engine units: prices and money are USD × 1e8, quantity is whole base units, mmr is per-mille.
 */
import { describe, expect, it } from 'bun:test';

import { distanceToLiquidationPct, parseUsd, previewOrder, viewPosition } from './orderPreview';

const USD = 100_000_000n;

/** A market like the seeded ones: mmr 50‰ = 5% (so max leverage 10x), taker 10 and maker 5 over a 1e6 fee scale. */
const market = { mmr: 50n, takerRate: 10n, makerRate: 5n, feeScale: 1_000_000n };

describe('parseUsd', () => {
  it.each([
    ['500', 500n * USD],
    ['1,234.5', 123_450_000_000n],
    [' 0.00000001 ', 1n],
    ['98412.50', 9_841_250_000_000n],
  ])('should read %p as an exact engine amount', (text, expected) => {
    expect(parseUsd(text)).toBe(expected);
  });

  it.each(['', 'abc', '-5', '1.2.3', '0.000000001', '1e5'])(
    'should reject %p because it is not a non-negative USD amount with at most 8 decimals',
    (text) => {
      expect(parseUsd(text)).toBeNull();
    },
  );
});

describe('previewOrder', () => {
  it('should size a long so its margin never exceeds the amount put in (U1)', () => {
    // qty = floor(500 × 10 / 300) = floor(16.67) = 16; notional 16 × 300 = 4,800; margin 4,800 / 10 = 480 ≤ 500.
    const p = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 10n,
      price: 300n * USD,
      available: 1_000n * USD,
      isLimit: false,
    });
    expect(p.qty).toBe(16n);
    expect(p.notional).toBe(4_800n * USD);
    expect(p.margin).toBe(480n * USD);
    expect(p.problem).toBeNull();
  });

  it("should put a long's liquidation price where equity equals maintenance margin, rounded up (L1, R)", () => {
    // qty = 500 × 10 / 100 = 50, IM = 500. Lp = (E·q − IM) / (q·(1 − m)) = (5,000 − 500) / (50 × 0.95) = 94.736842105…
    // Rounded up at 1e-8: 94.73684211. Distance (100 − 94.73684211) / 100 = 5.263157…%.
    const p = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 10n,
      price: 100n * USD,
      available: 1_000n * USD,
      isLimit: false,
    });
    expect(p.qty).toBe(50n);
    expect(p.liquidationPrice).toBe(9_473_684_211n);
    expect(p.distancePct).toBeCloseTo(5.2632, 3);
  });

  it("should put a short's liquidation price above entry, rounded down (L1, L2, R)", () => {
    // Lp = (E·q + IM) / (q·(1 + m)) = 5,500 / 52.5 = 104.761904761…, rounded down at 1e-8: 104.76190476.
    // Distance (104.76190476 − 100) / 100 = 4.7619%.
    const p = previewOrder({
      ...market,
      side: 'SHORT',
      amount: 500n * USD,
      leverage: 10n,
      price: 100n * USD,
      available: 1_000n * USD,
      isLimit: false,
    });
    expect(p.liquidationPrice).toBe(10_476_190_476n);
    expect(p.distancePct).toBeCloseTo(4.7619, 3);
  });

  it('should move the liquidation price closer when leverage goes up (L4)', () => {
    const at5 = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 5n,
      price: 100n * USD,
      available: 1_000n * USD,
      isLimit: false,
    });
    const at10 = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 10n,
      price: 100n * USD,
      available: 1_000n * USD,
      isLimit: false,
    });
    // 5x: Lp = (2,500 − 500) / (25 × 0.95) = 84.21; 10x: 94.74. Closer to the 100 entry at 10x.
    expect(at5.liquidationPrice!).toBeLessThan(at10.liquidationPrice!);
    expect(at5.distancePct!).toBeGreaterThan(at10.distancePct!);
  });

  it('should charge the taker rate on a market order and the maker rate on a limit order, rounded up (F1, F2)', () => {
    // Notional 5,000. Taker: 5,000 × 10 / 1e6 = 0.05 USD = 5,000,000 units. Maker: 5,000 × 5 / 1e6 = 0.025 = 2,500,000.
    const taker = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 10n,
      price: 100n * USD,
      available: 1_000n * USD,
      isLimit: false,
    });
    const maker = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 10n,
      price: 100n * USD,
      available: 1_000n * USD,
      isLimit: true,
    });
    expect(taker.fee).toBe(5_000_000n);
    expect(maker.fee).toBe(2_500_000n);
  });

  it('should report the smallest amount that buys one unit when the amount is too small', () => {
    // BTC at 65,000 with 10x: 500 × 10 / 65,000 = 0.077 → qty 0. One unit needs 65,000 / 10 = 6,500 USD of margin.
    const p = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 10n,
      price: 65_000n * USD,
      available: 10_000n * USD,
      isLimit: false,
    });
    expect(p.qty).toBe(0n);
    expect(p.problem).toEqual({ kind: 'below-minimum', minAmount: 6_500n * USD });
  });

  it("should refuse leverage above the market's cap (M2)", () => {
    // mmr 5% → max leverage = min(50, floor(1 / (2 × 0.05))) = 10.
    const p = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 11n,
      price: 100n * USD,
      available: 1_000n * USD,
      isLimit: false,
    });
    expect(p.maxLeverage).toBe(10n);
    expect(p.problem).toEqual({ kind: 'leverage', max: 10n });
  });

  it('should refuse an amount above what is available', () => {
    const p = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 10n,
      price: 100n * USD,
      available: 499n * USD,
      isLimit: false,
    });
    expect(p.problem).toEqual({ kind: 'insufficient', available: 499n * USD });
  });

  it('should ask for an amount when none is entered', () => {
    const p = previewOrder({
      ...market,
      side: 'LONG',
      amount: 0n,
      leverage: 10n,
      price: 100n * USD,
      available: 1_000n * USD,
      isLimit: false,
    });
    expect(p.problem).toEqual({ kind: 'no-amount' });
    expect(p.liquidationPrice).toBeNull();
  });

  it('should not preview without a price', () => {
    const p = previewOrder({
      ...market,
      side: 'LONG',
      amount: 500n * USD,
      leverage: 10n,
      price: 0n,
      available: 1_000n * USD,
      isLimit: false,
    });
    expect(p.problem).toEqual({ kind: 'no-price' });
  });
});

describe('viewPosition', () => {
  const long = { side: 'LONG' as const, qty: '50', avgPrice: String(100n * USD), liquidationPrice: '9473684211' };

  it("should show a loss with its sign when a long's mark is below entry (P1)", () => {
    // PnL = (90 − 100) × 50 = −500 USD.
    expect(viewPosition(long, 90n * USD).pnl).toBe(-500n * USD);
  });

  it("should show a short's profit when the mark falls (P1)", () => {
    // PnL = −1 × (90 − 100) × 50 = +500 USD.
    expect(viewPosition({ ...long, side: 'SHORT', liquidationPrice: '10476190476' }, 90n * USD).pnl).toBe(500n * USD);
  });

  it('should measure the distance to liquidation from the mark price', () => {
    // Mark 98, Lp 94.73684211: (98 − 94.73684211) / 98 = 3.3298%.
    expect(viewPosition(long, 98n * USD).distancePct).toBeCloseTo(3.3298, 3);
  });
});

describe('distanceToLiquidationPct', () => {
  it("should be zero once a long's mark is at or below its liquidation price (L6)", () => {
    expect(distanceToLiquidationPct('LONG', 90n * USD, 9_473_684_211n)).toBe(0);
  });

  it("should be zero once a short's mark is at or above its liquidation price (L6)", () => {
    expect(distanceToLiquidationPct('SHORT', 105n * USD, 10_476_190_476n)).toBe(0);
  });
});
