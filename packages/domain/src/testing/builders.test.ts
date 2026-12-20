import { describe, expect, it } from 'bun:test';
import { aMarket, aPosition, anOrder } from './builders';
import { coins, usd, mmrPct } from './units';

describe('aMarket', () => {
  it('should default to a 0.5% maintenance margin market', () => {
    const m = aMarket().build();
    expect(m.mmr).toBe(5n);
    expect(m.marketId.length).toBeGreaterThan(0);
  });

  it('should apply overrides', () => {
    const m = aMarket().withMmr(mmrPct('5')).withMarkPrice(usd('65000')).build();
    expect(m.mmr).toBe(50n);
    expect(m.markPrice).toBe(usd('65000'));
  });
});

describe('aPosition', () => {
  it('should derive margin from leverage: 100 × 2 at 10x is 20 USD', () => {
    const p = aPosition().long().entry(usd('100')).qty(coins('2')).leverage(10n).build();
    expect(p.initialMargin).toBe(usd('20'));
    expect(p.side).toBe('LONG');
  });

  it('should round margin up when leverage does not divide notional', () => {
    // notional 1e-8 USD × 1 coin = 1 unit; 1 / 3 → must round up to 1 unit
    const p = aPosition().entry(1n).qty(coins('1')).leverage(3n).build();
    expect(p.initialMargin).toBe(1n);
  });

  it('should derive margin for a fractional size: 0.05 × 98,000 at 10x is 490 USD', () => {
    const p = aPosition().long().entry(usd('98000')).qty(coins('0.05')).leverage(10n).build();
    expect(p.initialMargin).toBe(usd('490'));
  });

  it('should default to one whole coin in base units', () => {
    expect(aPosition().build().qty).toBe(100_000_000n);
    expect(anOrder().build().qty).toBe(100_000_000n);
  });

  it('should accept an explicit margin', () => {
    const p = aPosition().short().entry(usd('100')).qty(coins('1')).margin(usd('7')).build();
    expect(p.initialMargin).toBe(usd('7'));
    expect(p.side).toBe('SHORT');
  });
});

describe('anOrder', () => {
  it('should build a limit long by default with unique ids', () => {
    const a = anOrder().build();
    const b = anOrder().build();
    expect(a.type).toBe('LIMIT');
    expect(a.side).toBe('LONG');
    expect(a.orderId).not.toBe(b.orderId);
  });

  it('should build a market short', () => {
    const o = anOrder().market().short().qty(coins('3')).build();
    expect(o.type).toBe('MARKET');
    expect(o.side).toBe('SHORT');
    expect(o.price).toBe(0n);
    expect(o.qty).toBe(300_000_000n); // 3 coins in base units
  });
});
