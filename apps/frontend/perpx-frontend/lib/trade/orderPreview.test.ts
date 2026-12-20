/**
 * Order card and position maths (docs/testing-strategy.md, invariants L1–L5, M1–M2, P1, F1–F2, R, O6–O8).
 * Every expected value is worked out by hand in the comment beside it; nothing here calls the code to get an
 * expected value. Engine units: prices and money are USD × 1e8, quantity is base units (1e8 per coin), mmr is per-mille.
 */
import { describe, expect, it } from 'bun:test';

import { distanceToLiquidationPct, parseUsd, previewOrder, viewPosition, type OrderInput } from './orderPreview';

const USD = 100_000_000n;
/** One coin in base units (QTY_SCALE). */
const COIN = 100_000_000n;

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
  // The order card sends a quantity (base units, 1e8 per coin), not a margin amount. Defaults: a long market order for 50 coins
  // at 10x, last trade 100, best bid 99 and best ask 100, with plenty available.
  const book = { bestBid: 99n * USD, bestAsk: 100n * USD };
  const order = (overrides: Partial<OrderInput> = {}): OrderInput => ({
    ...market,
    side: 'LONG',
    type: 'MARKET',
    qty: 50n * COIN,
    leverage: 10n,
    livePrice: 100n * USD,
    limitPrice: null,
    book,
    available: 1_000_000n * USD,
    ...overrides,
  });

  it('should price a market order at the live price: order value = qty × price, you pay = value / leverage (M1)', () => {
    // 16 × 300 = 4,800 order value; 4,800 / 10 = 480 to pay.
    const p = previewOrder(
      order({ qty: 16n * COIN, livePrice: 300n * USD, book: { bestBid: 299n * USD, bestAsk: 300n * USD } }),
    );
    expect(p.qty).toBe(16n * COIN);
    expect(p.notional).toBe(4_800n * USD);
    expect(p.margin).toBe(480n * USD);
    expect(p.problem).toBeNull();
  });

  it('should value 0.05 BTC at 98,000 and 10x: order value 4,900, you pay 490', () => {
    // 0.05 × 98,000 = 4,900; 4,900 / 10 = 490.
    const p = previewOrder(
      order({ qty: 5_000_000n, livePrice: 98_000n * USD, book: { bestBid: 97_990n * USD, bestAsk: 98_000n * USD } }),
    );
    expect(p.notional).toBe(4_900n * USD);
    expect(p.margin).toBe(490n * USD);
  });

  it('should round what you pay up (M1, R)', () => {
    // 1 × 100.00000001 / 3 = 33.33333333667 → 3,333,333,333.67 units → up to 3,333,333,334.
    const p = previewOrder(order({ qty: COIN, leverage: 3n, livePrice: 10_000_000_001n }));
    expect(p.margin).toBe(3_333_333_334n);
  });

  it("should put a long's liquidation price where equity equals maintenance margin, rounded up (L1, R)", () => {
    // 50 × 100 = 5,000, IM = 500. Lp = (E·q − IM) / (q·(1 − m)) = (5,000 − 500) / (50 × 0.95) = 94.736842105…
    // Rounded up at 1e-8: 94.73684211. Distance (100 − 94.73684211) / 100 = 5.263157…%.
    const p = previewOrder(order());
    expect(p.liquidationPrice).toBe(9_473_684_211n);
    expect(p.distancePct).toBeCloseTo(5.2632, 3);
  });

  it("should put a short's liquidation price above entry, rounded down (L1, L2, R)", () => {
    // Lp = (E·q + IM) / (q·(1 + m)) = 5,500 / 52.5 = 104.761904761…, rounded down at 1e-8: 104.76190476.
    // Distance (104.76190476 − 100) / 100 = 4.7619%.
    const p = previewOrder(order({ side: 'SHORT' }));
    expect(p.liquidationPrice).toBe(10_476_190_476n);
    expect(p.distancePct).toBeCloseTo(4.7619, 3);
  });

  it('should change what you pay but not the quantity when leverage moves, and move liquidation closer (L4)', () => {
    // 5x: pay 5,000 / 5 = 1,000; Lp = (5,000 − 1,000) / 47.5 = 84.2105263… → up 84.21052632.
    // 10x: pay 500; Lp 94.73684211. Closer to the 100 entry at 10x.
    const at5 = previewOrder(order({ leverage: 5n }));
    const at10 = previewOrder(order({ leverage: 10n }));
    expect(at5.qty).toBe(50n * COIN);
    expect(at10.qty).toBe(50n * COIN);
    expect(at5.margin).toBe(1_000n * USD);
    expect(at10.margin).toBe(500n * USD);
    expect(at5.liquidationPrice).toBe(8_421_052_632n);
    expect(at5.liquidationPrice!).toBeLessThan(at10.liquidationPrice!);
  });

  it('should price a waiting limit order and its liquidation at the limit price, not the live price', () => {
    // Long limit 90, market 100: value 50 × 90 = 4,500, pay 450.
    // Lp = (4,500 − 450) / (50 × 0.95) = 4,050 / 47.5 = 85.263157894… → up 85.26315790.
    // Distance from the limit price: (90 − 85.2631579) / 90 = 5.263%.
    const p = previewOrder(order({ type: 'LIMIT', limitPrice: 90n * USD }));
    expect(p.price).toBe(90n * USD);
    expect(p.notional).toBe(4_500n * USD);
    expect(p.margin).toBe(450n * USD);
    expect(p.marketable).toBe(false);
    expect(p.liquidationPrice).toBe(8_526_315_790n);
    expect(p.distancePct).toBeCloseTo(5.2632, 3);
  });

  it('should charge the taker rate on a market order, rounded up (F1, F2)', () => {
    // Value 5,000. Taker: 5,000 × 10 / 1e6 = 0.05 USD = 5,000,000 units.
    const p = previewOrder(order());
    expect(p.feeKind).toBe('taker');
    expect(p.fee).toBe(5_000_000n);
  });

  it('should charge the maker rate on a limit order that waits (F1)', () => {
    // Long limit 99 under the 100 ask waits. Value 4,950 × 5 / 1e6 = 0.02475 USD = 2,475,000 units.
    const p = previewOrder(order({ type: 'LIMIT', limitPrice: 99n * USD }));
    expect(p.marketable).toBe(false);
    expect(p.feeKind).toBe('maker');
    expect(p.fee).toBe(2_475_000n);
  });

  it('should charge the taker rate on a long limit exactly at the best ask, because it fills now (F1)', () => {
    // The engine matches asks at or below the limit. Value 5,000 × 10 / 1e6 = 5,000,000 units.
    const p = previewOrder(order({ type: 'LIMIT', limitPrice: 100n * USD }));
    expect(p.marketable).toBe(true);
    expect(p.feeKind).toBe('taker');
    expect(p.fee).toBe(5_000_000n);
  });

  it('should charge the taker rate on a short limit exactly at the best bid (F1)', () => {
    // Value 50 × 99 = 4,950 × 10 / 1e6 = 0.0495 USD = 4,950,000 units.
    const p = previewOrder(order({ side: 'SHORT', type: 'LIMIT', limitPrice: 99n * USD }));
    expect(p.marketable).toBe(true);
    expect(p.fee).toBe(4_950_000n);
  });

  it('should accept exactly the minimum quantity, one base unit', () => {
    // 0.00000001 × 100 = 0.000001 USD = 100 units; pay ceil(100 / 10) = 10 units.
    const p = previewOrder(order({ qty: 1n }));
    expect(p.notional).toBe(100n);
    expect(p.margin).toBe(10n);
    expect(p.problem).toBeNull();
  });

  it('should report the minimum when the quantity rounds down to nothing', () => {
    // Nothing left after rounding down to the step; the minimum is one base unit.
    const p = previewOrder(order({ qty: 0n }));
    expect(p.problem).toEqual({ kind: 'below-minimum', min: 1n });
    expect(p.liquidationPrice).toBeNull();
  });

  it("should refuse leverage above the market's cap (M2)", () => {
    // mmr 5% → max leverage = min(50, floor(1 / (2 × 0.05))) = 10.
    const p = previewOrder(order({ leverage: 11n }));
    expect(p.maxLeverage).toBe(10n);
    expect(p.problem).toEqual({ kind: 'leverage', max: 10n });
  });

  // The engine locks value / leverage + the taker fee, both rounded down, at the limit price for a limit order
  // (engine.ts lockMargin), and only when available is strictly more than that (user.ts lockAmount).
  it('should refuse a limit order whose lock is exactly the available balance', () => {
    // Long limit 99 (waits): value 4,950. Lock = 4,950 / 10 + 4,950 × 10 / 1e6 = 495 + 0.0495 = 495.0495.
    const needed = 49_504_950_000n;
    const p = previewOrder(order({ type: 'LIMIT', limitPrice: 99n * USD, available: needed }));
    expect(p.problem).toEqual({ kind: 'insufficient', available: needed, needed });
  });

  it('should accept a limit order when one engine unit more than the lock is available', () => {
    const p = previewOrder(order({ type: 'LIMIT', limitPrice: 99n * USD, available: 49_504_950_001n }));
    expect(p.problem).toBeNull();
  });

  it('should check a long market order against the lock at the best ask + 5%', () => {
    // Lock price 100 + 5 = 105. Value 50 × 105 = 5,250. Lock = 525 + 5,250 × 10 / 1e6 = 525.0525.
    // You pay is still shown at the live price (500), but 525.0525 must be available.
    const short = previewOrder(order({ available: 52_505_250_000n }));
    const enough = previewOrder(order({ available: 52_505_250_001n }));
    expect(short.margin).toBe(500n * USD);
    expect(short.problem).toEqual({ kind: 'insufficient', available: 52_505_250_000n, needed: 52_505_250_000n });
    expect(enough.problem).toBeNull();
  });

  it('should check a short market order against the lock at the best bid − 5%', () => {
    // Lock price 99 − 4.95 = 94.05. Value 50 × 94.05 = 4,702.5. Lock = 470.25 + 4,702.5 × 10 / 1e6 = 470.297025.
    const p = previewOrder(order({ side: 'SHORT', available: 47_029_702_500n }));
    expect(p.problem).toEqual({ kind: 'insufficient', available: 47_029_702_500n, needed: 47_029_702_500n });
  });

  it('should refuse a market order when nobody is on the other side of the book', () => {
    // The engine rejects it ("NO SELL ORDERS"), so the card says so first.
    const p = previewOrder(order({ book: { bestBid: 99n * USD, bestAsk: null } }));
    expect(p.problem).toEqual({ kind: 'no-liquidity' });
  });

  it('should ask for a quantity when none is entered', () => {
    const p = previewOrder(order({ qty: null }));
    expect(p.problem).toEqual({ kind: 'no-quantity' });
    expect(p.liquidationPrice).toBeNull();
  });

  it('should ask for a limit price when a limit order has none', () => {
    const p = previewOrder(order({ type: 'LIMIT', limitPrice: null }));
    expect(p.problem).toEqual({ kind: 'no-limit-price' });
  });

  it('should refuse a limit price with cents, because the API takes whole USD', () => {
    const p = previewOrder(order({ type: 'LIMIT', limitPrice: 99n * USD + 50_000_000n }));
    expect(p.problem).toEqual({ kind: 'limit-not-whole' });
  });

  it('should wait for a price before previewing a market order', () => {
    const p = previewOrder(order({ livePrice: null }));
    expect(p.problem).toEqual({ kind: 'no-price' });
  });
});

describe('viewPosition', () => {
  const long = {
    side: 'LONG' as const,
    qty: String(50n * COIN),
    avgPrice: String(100n * USD),
    liquidationPrice: '9473684211',
  };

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
