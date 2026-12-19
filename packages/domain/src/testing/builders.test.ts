import { describe, expect, it } from "bun:test";
import { aMarket, aPosition, anOrder } from "./builders";
import { usd, mmrPct } from "./units";

describe("aMarket", () => {
  it("should default to a 0.5% maintenance margin market", () => {
    const m = aMarket().build();
    expect(m.mmr).toBe(5n);
    expect(m.marketId.length).toBeGreaterThan(0);
  });

  it("should apply overrides", () => {
    const m = aMarket().withMmr(mmrPct("5")).withMarkPrice(usd("65000")).build();
    expect(m.mmr).toBe(50n);
    expect(m.markPrice).toBe(usd("65000"));
  });
});

describe("aPosition", () => {
  it("should derive margin from leverage: 100 × 2 at 10x is 20 USD", () => {
    const p = aPosition().long().entry(usd("100")).qty(2n).leverage(10n).build();
    expect(p.initialMargin).toBe(usd("20"));
    expect(p.side).toBe("LONG");
  });

  it("should round margin up when leverage does not divide notional", () => {
    // notional 1e-8 USD × 1 = 1 unit; 1 / 3 → must round up to 1 unit
    const p = aPosition().entry(1n).qty(1n).leverage(3n).build();
    expect(p.initialMargin).toBe(1n);
  });

  it("should accept an explicit margin", () => {
    const p = aPosition().short().entry(usd("100")).qty(1n).margin(usd("7")).build();
    expect(p.initialMargin).toBe(usd("7"));
    expect(p.side).toBe("SHORT");
  });
});

describe("anOrder", () => {
  it("should build a limit long by default with unique ids", () => {
    const a = anOrder().build();
    const b = anOrder().build();
    expect(a.type).toBe("LIMIT");
    expect(a.side).toBe("LONG");
    expect(a.orderId).not.toBe(b.orderId);
  });

  it("should build a market short", () => {
    const o = anOrder().market().short().qty(3n).build();
    expect(o.type).toBe("MARKET");
    expect(o.side).toBe("SHORT");
    expect(o.price).toBe(0n);
    expect(o.qty).toBe(3n);
  });
});
