import { test, expect, describe } from 'bun:test';
import { ladder, walk, qtyFor } from './quotes';

describe('ladder', () => {
  const l = ladder({ ref: 65000, levels: 4, halfSpreadBps: 5, stepBps: 5, notionalUsd: 500 });

  test('bids sit strictly below the reference and asks strictly above', () => {
    expect(l.bids.every((o) => o.price < 65000)).toBe(true);
    expect(l.asks.every((o) => o.price > 65000)).toBe(true);
  });
  test('the book never crosses itself', () => {
    expect(Math.max(...l.bids.map((o) => o.price))).toBeLessThan(Math.min(...l.asks.map((o) => o.price)));
  });
  test('prices are whole USD and distinct, even when a bps step is under $1', () => {
    const cheap = ladder({ ref: 3500, levels: 5, halfSpreadBps: 1, stepBps: 1, notionalUsd: 500 });
    for (const side of [cheap.bids, cheap.asks]) {
      const p = side.map((o) => o.price);
      expect(p.every(Number.isInteger)).toBe(true);
      expect(new Set(p).size).toBe(p.length);
    }
  });
  test('levels get further from the reference', () => {
    const b = l.bids.map((o) => o.price);
    expect([...b].sort((x, y) => y - x)).toEqual(b);
  });
});

describe('qtyFor', () => {
  test('is a positive decimal with at most 8 decimals', () => {
    const q = qtyFor(500, 65000);
    expect(q).toMatch(/^\d+(\.\d{1,8})?$/);
    expect(Number(q)).toBeGreaterThan(0);
  });
  test('is worth about the target notional', () => {
    expect(Number(qtyFor(500, 65000)) * 65000).toBeCloseTo(500, -1);
  });
});

describe('walk', () => {
  test('stays within the band around the mark price', () => {
    let p = 65000;
    for (let i = 0; i < 5000; i++) p = walk(p, 65000, 0.02, Math.random);
    expect(p).toBeGreaterThanOrEqual(65000 * 0.98);
    expect(p).toBeLessThanOrEqual(65000 * 1.02);
  });
});
