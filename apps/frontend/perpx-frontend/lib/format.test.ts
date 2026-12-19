import { describe, expect, it } from "bun:test";

import {
  formatPercent,
  formatScaled,
  formatSignedNumber,
  formatSignedPercent,
  formatSignedUnits,
  formatUnits,
} from "./format";

const PRICE_SCALE = 100_000_000n; // engine prices are integers × 1e8

describe("formatUnits (exact scaled-integer display)", () => {
  it.each([
    // [raw integer, scale, decimals, expected, worked example]
    [9_841_250_000_000n, PRICE_SCALE, 2, "98,412.50", "9,841,250,000,000 / 1e8 = 98,412.5"],
    [100_000_000n, PRICE_SCALE, 2, "1.00", "1e8 / 1e8 = 1"],
    [0n, PRICE_SCALE, 2, "0.00", "zero"],
    [32_140_000n, PRICE_SCALE, 4, "0.3214", "sub-dollar price keeps 4 places"],
    [150n, 100n, 2, "1.50", "150 cents"],
    [-150n, 100n, 2, "-1.50", "negative amounts keep their sign"],
    [1_000_000_000_000n, 1n, 0, "1,000,000,000,000", "thousands grouping"],
  ] as const)("should show %p / %p at %p places as %p (%s)", (raw, scale, decimals, expected) => {
    expect(formatUnits(raw, scale, decimals)).toBe(expected);
  });

  it("should stay exact above 2^53 where floating point would drift", () => {
    // 2^53 + 1 = 9,007,199,254,740,993 cannot be represented by a JS number:
    // Number(9007199254740993n) === 9007199254740992.
    expect(formatUnits(9_007_199_254_740_993n, 1n, 0)).toBe("9,007,199,254,740,993");
  });

  it("should stay exact for a large balance scaled by 1e8", () => {
    // 123,456,789,012.34567891 USDC → 2 places, half away from zero → 123,456,789,012.35
    expect(formatUnits("12345678901234567891", PRICE_SCALE, 2)).toBe("123,456,789,012.35");
  });

  it("should round half away from zero when hiding digits", () => {
    // 1.25 → 1.3 and -1.25 → -1.3 (display rounding, symmetric for gains and losses)
    expect(formatUnits(125n, 100n, 1)).toBe("1.3");
    expect(formatUnits(-125n, 100n, 1)).toBe("-1.3");
    expect(formatUnits(124n, 100n, 1)).toBe("1.2");
  });

  it("should accept integer strings as the API sends them", () => {
    expect(formatUnits("9841250000000", "100000000", 2)).toBe("98,412.50");
  });

  it("should accept scales that are not powers of ten", () => {
    // 10 / 4 = 2.5
    expect(formatUnits(10n, 4n, 1)).toBe("2.5");
  });

  it("should return a placeholder for missing or malformed values", () => {
    expect(formatUnits(null, PRICE_SCALE)).toBe("--");
    expect(formatUnits(undefined, PRICE_SCALE)).toBe("--");
    expect(formatUnits("12.5", PRICE_SCALE)).toBe("--");
    expect(formatUnits("abc", PRICE_SCALE)).toBe("--");
    expect(formatUnits(1n, 0n)).toBe("--");
  });
});

describe("formatSignedUnits (profit and loss always carry a sign, U2)", () => {
  it("should prefix gains with +", () => {
    expect(formatSignedUnits(65_600n, 100n)).toBe("+656.00");
  });

  it("should prefix losses with -", () => {
    expect(formatSignedUnits(-138_200n, 100n)).toBe("-1,382.00");
  });

  it("should show zero as +0.00 so a sign is always present", () => {
    expect(formatSignedUnits(0n, 100n)).toBe("+0.00");
  });

  it("should not show -0.00 when a tiny loss rounds to zero", () => {
    // -0.004 rounds to 0.00 at two places; a signed zero would read as a loss that is not shown.
    expect(formatSignedUnits(-4n, 1000n)).toBe("+0.00");
  });

  it("should return a placeholder for malformed values", () => {
    expect(formatSignedUnits("x", 100n)).toBe("--");
  });
});

describe("formatSignedNumber and formatSignedPercent (already-decimal values)", () => {
  it.each([
    [1068.333, 2, "+1,068.33"],
    [-33.84, 2, "-33.84"],
    [0, 2, "+0.00"],
    [-0.001, 2, "+0.00"],
  ] as const)("should format %p at %p places as %p", (value, decimals, expected) => {
    expect(formatSignedNumber(value, decimals)).toBe(expected);
  });

  it("should add a percent sign and keep the sign", () => {
    expect(formatSignedPercent(1.4)).toBe("+1.40%");
    expect(formatSignedPercent(-2.31)).toBe("-2.31%");
    expect(formatSignedPercent(0)).toBe("+0.00%");
  });

  it("should return a placeholder for non-finite input", () => {
    expect(formatSignedNumber(Number.NaN)).toBe("--");
    expect(formatSignedPercent(Number.POSITIVE_INFINITY)).toBe("--");
  });
});

describe("existing helpers keep working", () => {
  it("should keep formatScaled behaviour", () => {
    expect(formatScaled("9841250000000", 100_000_000)).toBe("98,412.50");
    expect(formatScaled(null, 100)).toBe("--");
  });

  it("should keep formatPercent behaviour", () => {
    expect(formatPercent(1.4)).toBe("+1.40%");
    expect(formatPercent(-0.82)).toBe("-0.82%");
  });
});
