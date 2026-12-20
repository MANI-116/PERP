/**
 * Account value and its breakdown (docs/testing-strategy.md, P1, U2). Values worked out by hand beside each case.
 * Engine units: money and prices are USD × 1e8, quantity is base units (1 coin = 1e8 units, so 0.5 BTC = 50,000,000).
 *
 * Account value = available + held for open orders + Σ over open positions (margin + unrealised PnL).
 * The engine moves a position's margin out of the user's collateral when it fills, so `locked` holds only
 * margin reserved by open orders, and the margin in positions must be added from the positions themselves.
 */
import { describe, expect, it } from 'bun:test';

import { accountValue, breakdownByMarket, positionValue, type HeldPosition } from './value';

const USD = 100_000_000n;

const btcLong: HeldPosition = {
  id: 'p1',
  marketId: 'btc',
  side: 'LONG',
  qty: 50_000_000n, // 0.5 BTC
  entry: 100n * USD,
  initialMargin: 40n * USD,
  mark: 140n * USD,
};

const ethShort: HeldPosition = {
  id: 'p2',
  marketId: 'eth',
  side: 'SHORT',
  qty: 150_000_000n, // 1.5 ETH
  entry: 50n * USD,
  initialMargin: 30n * USD,
  mark: 70n * USD,
};

describe('positionValue', () => {
  it('should add unrealised profit to the margin of a long', () => {
    // PnL = (140 − 100) × 0.5 = +20. Value = 40 + 20 = 60.
    expect(positionValue(btcLong)).toEqual({ margin: 40n * USD, pnl: 20n * USD, value: 60n * USD, priced: true });
  });

  it('should subtract the loss of a short when the price rises', () => {
    // PnL = −(70 − 50) × 1.5 = −30. Value = 30 − 30 = 0.
    expect(positionValue(ethShort)).toEqual({ margin: 30n * USD, pnl: -30n * USD, value: 0n, priced: true });
  });

  it('should count only the margin, and say so, when there is no price for the market', () => {
    // No mark: PnL is unknown, so it is not invented. Value = margin 40.
    expect(positionValue({ ...btcLong, mark: null })).toEqual({
      margin: 40n * USD,
      pnl: 0n,
      value: 40n * USD,
      priced: false,
    });
  });

  it('should round a fractional loss against the trader', () => {
    // 1 base unit (0.00000001 BTC) long, price down 0.5 USD: exact PnL −0.5 unit → −1 unit. Value 40 − 1 unit.
    const tiny = { ...btcLong, qty: 1n, mark: 100n * USD - 50_000_000n };
    expect(positionValue(tiny).pnl).toBe(-1n);
    expect(positionValue(tiny).value).toBe(40n * USD - 1n);
  });
});

describe('accountValue', () => {
  it('should add cash, margin held for orders, and each position', () => {
    // 1,000 available + 25 held for orders + (40 + 20) + (30 − 30) = 1,085.
    // Margin in positions 40 + 30 = 70; PnL +20 − 30 = −10.
    const value = accountValue({ available: 1_000n * USD, locked: 25n * USD, positions: [btcLong, ethShort] });
    expect(value).toEqual({
      total: 1_085n * USD,
      available: 1_000n * USD,
      inOrders: 25n * USD,
      inPositions: 70n * USD,
      pnl: -10n * USD,
      allPriced: true,
    });
  });

  it('should be the cash alone with no positions', () => {
    const value = accountValue({ available: 12n * USD, locked: 0n, positions: [] });
    expect(value.total).toBe(12n * USD);
    expect(value.pnl).toBe(0n);
  });

  it('should flag the total when a position has no price', () => {
    expect(accountValue({ available: 0n, locked: 0n, positions: [{ ...btcLong, mark: null }] }).allPriced).toBe(false);
  });
});

describe('breakdownByMarket', () => {
  it("should give each market's value and its share of the account, largest first", () => {
    // Total 1,085 (above). btc 60 / 1,085 = 5.5299…% → 552 bps (rounded down). eth 0 → 0 bps.
    const rows = breakdownByMarket({ available: 1_000n * USD, locked: 25n * USD, positions: [btcLong, ethShort] });
    expect(rows).toEqual([
      { marketId: 'btc', value: 60n * USD, pnl: 20n * USD, shareBps: 552n },
      { marketId: 'eth', value: 0n, pnl: -30n * USD, shareBps: 0n },
    ]);
  });

  it('should merge positions in the same market', () => {
    // Two btc positions worth 60 each: 120 of a 120 total = 10,000 bps.
    const rows = breakdownByMarket({ available: 0n, locked: 0n, positions: [btcLong, { ...btcLong, id: 'p3' }] });
    expect(rows).toEqual([{ marketId: 'btc', value: 120n * USD, pnl: 40n * USD, shareBps: 10_000n }]);
  });

  it('should give a market under water a zero share rather than a negative one', () => {
    // eth short at 90: PnL −(90 − 50) × 1.5 = −60, value 30 − 60 = −30. Total 100 − 30 = 70. Share 0.
    const rows = breakdownByMarket({
      available: 100n * USD,
      locked: 0n,
      positions: [{ ...ethShort, mark: 90n * USD }],
    });
    expect(rows).toEqual([{ marketId: 'eth', value: -30n * USD, pnl: -60n * USD, shareBps: 0n }]);
  });
});
