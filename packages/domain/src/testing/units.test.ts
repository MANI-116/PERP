import { describe, expect, it } from 'bun:test';
import { coins, usd, mmrPct, feeRatePct } from './units';

describe('usd()', () => {
  it.each([
    // human value      → USD × 1e8
    ['1', 100_000_000n],
    ['98412.5', 9_841_250_000_000n], // 98412.5 × 1e8
    ['0.00000001', 1n], // smallest representable unit
    ['-2.5', -250_000_000n],
    ['0', 0n],
  ])('should convert %s USD to %p engine units', (value, expected) => {
    expect(usd(value)).toBe(expected);
  });

  it('should reject more precision than the engine can hold', () => {
    expect(() => usd('0.000000001')).toThrow();
  });

  it('should reject malformed input', () => {
    expect(() => usd('1e5')).toThrow();
    expect(() => usd('')).toThrow();
  });
});

describe('mmrPct()', () => {
  it.each([
    ['0.5', 5n], // 0.5% = 5 / 1000
    ['5', 50n], // 5% = 50 / 1000
    ['0.1', 1n],
  ])('should convert %s%% to %p per-mille', (pct, expected) => {
    expect(mmrPct(pct)).toBe(expected);
  });

  it('should reject a rate that per-mille cannot represent', () => {
    expect(() => mmrPct('0.25')).toThrow(); // would be 2.5 per-mille
  });
});

describe('feeRatePct()', () => {
  it('should express 0.05% against a scale of 10_000 as 5', () => {
    expect(feeRatePct('0.05', 10_000n)).toBe(5n);
  });

  it('should express 0.1% against a scale of 1_000_000 as 1000', () => {
    expect(feeRatePct('0.1', 1_000_000n)).toBe(1000n);
  });

  it('should reject a rate the scale cannot represent', () => {
    expect(() => feeRatePct('0.005', 100n)).toThrow();
  });
});

describe('coins()', () => {
  it.each([
    // coins          → base units (coins × 1e8)
    ['1', 100_000_000n],
    ['0.05', 5_000_000n],
    ['0.00000001', 1n], // one base unit
  ])('should convert %s coins to %p base units', (value, expected) => {
    expect(coins(value)).toBe(expected);
  });

  it('should reject more precision than a base unit', () => {
    expect(() => coins('0.000000001')).toThrow();
  });
});
