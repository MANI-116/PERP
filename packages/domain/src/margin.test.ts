import { describe, expect, it } from 'bun:test';
import { initialMargin, isSolventAtOpen, maxLeverage } from './margin';
import { coins, mmrPct, usd } from './testing';

/**
 * Quantities are base units (QTY_SCALE = 1e8 per coin), written through `coins()`.
 * M1: IM = E·q / (QTY_SCALE·leverage), rounded up.
 */
describe('initialMargin (M1)', () => {
  it.each([
    // entry, qty, leverage → margin; worked by hand
    [usd('100'), coins('2'), 10n, usd('20')], // 200 / 10
    [usd('98412.5'), coins('1'), 50n, usd('1968.25')], // 98412.5 / 50
    [usd('100'), coins('3'), 7n, 4_285_714_286n], // 300 / 7 = 42.857142857142857… → round up at 1e-8
    [usd('100'), coins('1'), 1n, usd('100')], // 1x: margin = notional
    // Fractional: 0.05 BTC at 98,000, 10x: notional 98,000 × 0.05 = 4,900; IM = 490
    [usd('98000'), coins('0.05'), 10n, usd('490')],
    // Partial fills of that order: 0.02 → 1,960 / 10 = 196; 0.03 → 2,940 / 10 = 294; 196 + 294 = 490
    [usd('98000'), coins('0.02'), 10n, usd('196')],
    [usd('98000'), coins('0.03'), 10n, usd('294')],
    // Short 0.3 ETH at 3,420.5, 5x: notional 1,026.15; IM 205.23
    [usd('3420.5'), coins('0.3'), 5n, usd('205.23')],
    // One base unit at 100 USD, 10x: 100 × 1e-8 / 10 = 1e-7 USD = 10 units exactly
    [usd('100'), 1n, 10n, 10n],
    // One base unit at 0.5 USD, 1x: 0.5 × 1e-8 = 5e-9 USD = 0.5 unit → round up to 1
    [usd('0.5'), 1n, 1n, 1n],
  ])('should require %p × %p / %px = %p', (entry, qty, lev, expected) => {
    expect(initialMargin({ entry, qty, leverage: lev })).toBe(expected);
  });

  it('should reject leverage below 1', () => {
    expect(() => initialMargin({ entry: usd('1'), qty: coins('1'), leverage: 0n })).toThrow();
  });
});

describe('maxLeverage (M2): min(50, floor(1 / (2·m)))', () => {
  it.each([
    [mmrPct('0.5'), 50n], // 1 / 0.01 = 100 → capped at 50
    [mmrPct('1'), 50n], // 1 / 0.02 = 50
    [mmrPct('2'), 25n], // 1 / 0.04 = 25
    [mmrPct('5'), 10n], // 1 / 0.10 = 10 (the seeded demo markets)
    [mmrPct('3'), 16n], // 1 / 0.06 = 16.67 → 16
    [mmrPct('10'), 5n],
    [mmrPct('50'), 1n],
    [0n, 50n], // no maintenance requirement → only the product cap applies
  ])('should allow at most %p per-mille → %px', (mmr, expected) => {
    expect(maxLeverage(mmr)).toBe(expected);
  });

  it('should allow no leverage at all when maintenance exceeds 50%', () => {
    expect(maxLeverage(mmrPct('60'))).toBe(0n);
  });
});

describe('isSolventAtOpen (L5): IM must exceed m·E·q / QTY_SCALE', () => {
  const entry = usd('100');
  it.each([
    // mmr 5% (seeded markets): IM% = 1 / lev
    [mmrPct('5'), 19n, true], // 5.26% > 5%
    [mmrPct('5'), 20n, false], // 5% = 5%: liquidatable at birth
    [mmrPct('5'), 25n, false], // 4% < 5%
    [mmrPct('0.5'), 50n, true], // 2% > 0.5%
    [mmrPct('0.5'), 200n, false], // 0.5% = 0.5%
  ])('mmr %p per-mille at %px → %p', (mmr, lev, expected) => {
    const im = initialMargin({ entry, qty: coins('1'), leverage: lev });
    expect(isSolventAtOpen({ entry, qty: coins('1'), initialMargin: im, mmr })).toBe(expected);
  });

  it('should give the same answer for a fractional quantity (leverage, not size, decides L5)', () => {
    // 0.05 coin: IM% is still 1 / lev, so 19x is solvent and 20x is not at m = 5%.
    const q = coins('0.05');
    const at = (lev: bigint) =>
      isSolventAtOpen({
        entry,
        qty: q,
        initialMargin: initialMargin({ entry, qty: q, leverage: lev }),
        mmr: mmrPct('5'),
      });
    expect(at(19n)).toBe(true);
    expect(at(20n)).toBe(false);
  });

  it('should treat every leverage up to maxLeverage as solvent', () => {
    for (let mmr = 1n; mmr <= 500n; mmr++) {
      const lev = maxLeverage(mmr);
      if (lev === 0n) continue;
      const im = initialMargin({ entry, qty: coins('1'), leverage: lev });
      expect(isSolventAtOpen({ entry, qty: coins('1'), initialMargin: im, mmr })).toBe(true);
    }
  });
});
