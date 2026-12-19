import { describe, expect, it } from "bun:test";
import { unrealizedPnl } from "./pnl";
import { fee } from "./fees";
import { usd } from "./testing";

describe("unrealizedPnl (P1): s·(P − E)·q", () => {
  it.each([
    ["LONG", usd("100"), usd("110"), 2n, usd("20")], // +10 × 2
    ["SHORT", usd("100"), usd("110"), 2n, usd("-20")], // −10 × 2
    ["LONG", usd("3420"), usd("3386.4"), 12n, usd("-403.2")], // −33.6 × 12
    ["SHORT", usd("3420"), usd("3386.4"), 12n, usd("403.2")],
    ["LONG", usd("100"), usd("100"), 5n, 0n],
  ] as const)("%s entry %p mark %p qty %p → %p", (side, entry, mark, qty, expected) => {
    expect(unrealizedPnl({ side, entry, mark, qty })).toBe(expected);
  });
});

describe("fee (F1, F2)", () => {
  it.each([
    [usd("1000"), 10n, 10_000n, usd("1")], // 0.1% of 1,000
    [usd("1000"), 5n, 10_000n, usd("0.5")], // 0.05%
    [usd("1000"), 10n, 1_000_000n, usd("0.01")], // 0.001% (seeded rate)
    [1n, 1n, 10_000n, 1n], // 1 × 1 / 10,000 = 0.0001 unit → round up to 1 (F2)
    [0n, 10n, 10_000n, 0n],
  ])("notional %p at %p / %p → %p", (notional, rate, scale, expected) => {
    expect(fee(notional, rate, scale)).toBe(expected);
  });

  it("should never be negative", () => {
    expect(() => fee(-1n, 10n, 10_000n)).toThrow();
    expect(() => fee(1n, -1n, 10_000n)).toThrow();
  });
});
