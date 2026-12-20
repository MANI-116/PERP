import { describe, expect, it } from 'bun:test';
import { formatQty, minQty, notional, parseQty } from './qty';
import { QTY_SCALE } from './units';
import { usd } from './testing';

describe('QTY_SCALE', () => {
  it('should be 1e8 base units per coin', () => {
    expect(QTY_SCALE).toBe(100_000_000n);
  });
});

describe('parseQty: decimal coin string → base units (exact, no floats)', () => {
  it.each([
    // coins          → base units (coins × 1e8)
    ['1', 100_000_000n],
    ['0.05', 5_000_000n], // 0.05 × 1e8
    ['0.00000001', 1n], // the smallest order: one base unit
    ['12.5', 1_250_000_000n],
    ['0.1', 10_000_000n],
    ['0.12345678', 12_345_678n],
    ['10', 1_000_000_000n],
    ['007', 700_000_000n], // leading zeros are harmless digits
    ['0.10000000', 10_000_000n], // trailing zeros within 8 decimals are fine
    // 0.1 + 0.2 in floats is 0.30000000000000004; string parsing is exact
    ['0.3', 30_000_000n],
  ])('should parse %s coins as %p base units', (value, expected) => {
    expect(parseQty(value)).toBe(expected);
  });

  it.each([
    ['0.000000001', 'more than 8 decimals'],
    ['0.123456789', 'more than 8 decimals'],
    ['0', 'zero'],
    ['0.00000000', 'zero'],
    ['-1', 'negative'],
    ['-0.05', 'negative'],
    ['1e5', 'exponent'],
    ['1E-8', 'exponent'],
    ['', 'empty'],
    [' 1', 'whitespace'],
    ['1.', 'dangling point'],
    ['.5', 'missing whole part'],
    ['+1', 'sign'],
    ['0x10', 'hex'],
    ['1,5', 'comma'],
    ['NaN', 'not a number'],
    ['Infinity', 'not a number'],
  ])('should reject %p (%s)', (value) => {
    expect(() => parseQty(value)).toThrow();
  });

  it('should reject a non-string', () => {
    expect(() => parseQty(5 as unknown as string)).toThrow();
  });
});

describe('formatQty: base units → decimal coin string', () => {
  it.each([
    [100_000_000n, '1'],
    [5_000_000n, '0.05'],
    [1n, '0.00000001'],
    [1_250_000_000n, '12.5'],
    [0n, '0'],
  ])('should format %p base units as %s coins', (units, expected) => {
    expect(formatQty(units)).toBe(expected);
  });

  it('should round-trip with parseQty', () => {
    for (const s of ['1', '0.05', '0.00000001', '12.5', '123.45678901']) {
      expect(formatQty(parseQty(s))).toBe(s);
    }
  });
});

describe('minQty', () => {
  it('should be one base unit (0.00000001 coin) for every market for now', () => {
    expect(minQty()).toBe(1n);
    expect(minQty({ marketId: 'btc' })).toBe(1n);
  });
});

describe('notional = price × qty / QTY_SCALE, rounded up (USD × 1e8)', () => {
  it.each([
    // 0.05 BTC at 98,000 USD: 98,000 × 0.05 = 4,900 USD
    [usd('98000'), 5_000_000n, usd('4900')],
    // 1 coin at 100 USD = 100 USD (the whole-coin case is unchanged in USD)
    [usd('100'), 100_000_000n, usd('100')],
    // 0.00000001 coin at 100 USD = 0.000001 USD = 100 units of 1e-8
    [usd('100'), 1n, 100n],
    // 1 base unit at 0.5 USD: 0.5e8 × 1 / 1e8 = 0.5 units → rounds up to 1
    [usd('0.5'), 1n, 1n],
    // 3 base units at 1e-8 USD = 3e-16 USD → rounds up to 1 unit
    [1n, 3n, 1n],
  ])('price %p × qty %p → %p', (price, qty, expected) => {
    expect(notional(price, qty)).toBe(expected);
  });
});
