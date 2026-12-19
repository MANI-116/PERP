import { describe, expect, it } from "bun:test";
import { initialMargin, isSolventAtOpen, maxLeverage } from "./margin";
import { mmrPct, usd } from "./testing";

describe("initialMargin (M1)", () => {
  it.each([
    // entry, qty, leverage → margin; worked by hand
    [usd("100"), 2n, 10n, usd("20")], // 200 / 10
    [usd("98412.5"), 1n, 50n, usd("1968.25")], // 98412.5 / 50
    [usd("100"), 3n, 7n, 4_285_714_286n], // 300 / 7 = 42.857142857142857… → round up at 1e-8
    [usd("100"), 1n, 1n, usd("100")], // 1x: margin = notional
  ])("should require %p × %p / %px = %p", (entry, qty, lev, expected) => {
    expect(initialMargin({ entry, qty, leverage: lev })).toBe(expected);
  });

  it("should reject leverage below 1", () => {
    expect(() => initialMargin({ entry: usd("1"), qty: 1n, leverage: 0n })).toThrow();
  });
});

describe("maxLeverage (M2): min(50, floor(1 / (2·m)))", () => {
  it.each([
    [mmrPct("0.5"), 50n], // 1 / 0.01 = 100 → capped at 50
    [mmrPct("1"), 50n], // 1 / 0.02 = 50
    [mmrPct("2"), 25n], // 1 / 0.04 = 25
    [mmrPct("5"), 10n], // 1 / 0.10 = 10 (the seeded demo markets)
    [mmrPct("3"), 16n], // 1 / 0.06 = 16.67 → 16
    [mmrPct("10"), 5n],
    [mmrPct("50"), 1n],
    [0n, 50n], // no maintenance requirement → only the product cap applies
  ])("should allow at most %p per-mille → %px", (mmr, expected) => {
    expect(maxLeverage(mmr)).toBe(expected);
  });

  it("should allow no leverage at all when maintenance exceeds 50%", () => {
    expect(maxLeverage(mmrPct("60"))).toBe(0n);
  });
});

describe("isSolventAtOpen (L5): IM must exceed m·E·q", () => {
  const entry = usd("100");
  it.each([
    // mmr 5% (seeded markets): IM% = 1 / lev
    [mmrPct("5"), 19n, true], // 5.26% > 5%
    [mmrPct("5"), 20n, false], // 5% = 5%: liquidatable at birth
    [mmrPct("5"), 25n, false], // 4% < 5%
    [mmrPct("0.5"), 50n, true], // 2% > 0.5%
    [mmrPct("0.5"), 200n, false], // 0.5% = 0.5%
  ])("mmr %p per-mille at %px → %p", (mmr, lev, expected) => {
    const im = initialMargin({ entry, qty: 1n, leverage: lev });
    expect(isSolventAtOpen({ entry, qty: 1n, initialMargin: im, mmr })).toBe(expected);
  });

  it("should treat every leverage up to maxLeverage as solvent", () => {
    for (let mmr = 1n; mmr <= 500n; mmr++) {
      const lev = maxLeverage(mmr);
      if (lev === 0n) continue;
      const im = initialMargin({ entry, qty: 1n, leverage: lev });
      expect(isSolventAtOpen({ entry, qty: 1n, initialMargin: im, mmr })).toBe(true);
    }
  });
});
