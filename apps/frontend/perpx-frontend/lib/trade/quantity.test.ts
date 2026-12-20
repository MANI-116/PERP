/**
 * Quantity field maths (docs/testing-strategy.md, invariants U1, U7, R).
 * Every expected value is worked out by hand in the comment beside it. Engine units: prices and money are
 * USD × 1e8; a quantity is base units, QTY_SCALE = 1e8 per coin, so 0.05 BTC = 5,000,000.
 */
import { describe, expect, it } from 'bun:test';

import {
  convertQuantityText,
  formatQuantity,
  orderValue,
  parseQuantity,
  quantityForValue,
  quantityFromText,
  quantityStep,
  quantityToApi,
} from './quantity';

const USD = 100_000_000n;
const COIN = 100_000_000n;
const step = quantityStep();

describe('quantityStep', () => {
  it('should be one base unit (0.00000001 coin) until the engine publishes a per-market step', () => {
    expect(step).toBe(1n);
  });
});

describe('parseQuantity', () => {
  it.each([
    ['0.05', 5_000_000n],
    ['2', 2n * COIN],
    ['1,000', 1_000n * COIN],
    [' 0.00000001 ', 1n],
  ])('should read %p coins exactly in base units', (text, expected) => {
    expect(parseQuantity(text, step)).toBe(expected);
  });

  it('should round digits past the eighth decimal down (R)', () => {
    // 0.123456789 → 0.12345678 coin = 12,345,678 base units, never 12,345,679.
    expect(parseQuantity('0.123456789', step)).toBe(12_345_678n);
  });

  it('should round down to a coarser step when the market has one', () => {
    // A 0.001-coin step is 100,000 base units: 0.0529 → 0.052 = 5,200,000.
    expect(parseQuantity('0.0529', 100_000n)).toBe(5_200_000n);
  });

  it.each(['', '  ', 'abc', '-1', '1e3'])('should treat %p as nothing entered', (text) => {
    expect(parseQuantity(text, step)).toBeNull();
  });
});

describe('quantityForValue', () => {
  it('should buy exactly 0.05 BTC with 4,900 USDC at 98,000', () => {
    // 4,900 / 98,000 = 0.05.
    expect(quantityForValue(4_900n * USD, 98_000n * USD, step)).toBe(5_000_000n);
  });

  it('should round down when the value is one engine unit short (U1, R)', () => {
    // (4,900 − 0.00000001) / 98,000 = 0.0499999999… → floor 0.04999999 coin.
    expect(quantityForValue(4_900n * USD - 1n, 98_000n * USD, step)).toBe(4_999_999n);
  });

  it('should convert 4,920.63 USDC at 98,000 to 0.05021051 BTC, rounded down', () => {
    // 4,920.63 / 98,000 = 0.050210510204… → 0.05021051.
    expect(quantityForValue(492_063_000_000n, 98_000n * USD, step)).toBe(5_021_051n);
  });

  it('should give nothing without a price', () => {
    expect(quantityForValue(1_000n * USD, 0n, step)).toBe(0n);
  });
});

describe('orderValue', () => {
  it('should be quantity times price: 0.05 BTC at 98,000 is 4,900 USD', () => {
    expect(orderValue(5_000_000n, 98_000n * USD)).toBe(4_900n * USD);
  });
});

describe('formatQuantity', () => {
  it.each([
    [5_000_000n, '0.05'],
    [2n * COIN, '2'],
    [1_500n * COIN, '1,500'],
    [1n, '0.00000001'],
  ])('should show %p base units as %p coins', (qty, text) => {
    expect(formatQuantity(qty)).toBe(text);
  });
});

describe('quantityToApi', () => {
  it.each([
    [5_000_000n, '0.05'],
    [1_500n * COIN, '1500'],
    [12_345_678n, '0.12345678'],
  ])('should send %p base units as the exact coin string %p', (qty, text) => {
    expect(quantityToApi(qty)).toBe(text);
  });
});

describe('quantityFromText', () => {
  it('should read coins directly in the coin unit', () => {
    expect(quantityFromText({ text: '0.05', unit: 'COIN', price: 98_000n * USD, step })).toBe(5_000_000n);
  });

  it('should convert a USDC value to coins, rounded down, in the USDC unit (U1)', () => {
    // 4,900 / 98,000 = 0.05.
    expect(quantityFromText({ text: '4,900', unit: 'USDC', price: 98_000n * USD, step })).toBe(5_000_000n);
  });

  it('should be null when nothing is typed', () => {
    expect(quantityFromText({ text: '', unit: 'USDC', price: 98_000n * USD, step })).toBeNull();
  });
});

describe('convertQuantityText', () => {
  it('should show the order value when switching from coins to USDC (U7)', () => {
    // 0.05 × 98,000 = 4,900.00.
    expect(convertQuantityText({ text: '0.05', from: 'COIN', to: 'USDC', price: 98_000n * USD, step })).toBe(
      '4,900.00',
    );
  });

  it('should show the exact coins the value buys when switching from USDC to coins (U7)', () => {
    // 4,920.63 / 98,000 → 0.05021051, which reads back as the same quantity.
    const text = convertQuantityText({ text: '4,920.63', from: 'USDC', to: 'COIN', price: 98_000n * USD, step });
    expect(text).toBe('0.05021051');
    expect(quantityFromText({ text, unit: 'COIN', price: 98_000n * USD, step })).toBe(
      quantityFromText({ text: '4,920.63', unit: 'USDC', price: 98_000n * USD, step }),
    );
  });

  it('should round the USDC value down to the cent, so the order never grows (U7, R)', () => {
    // 0.05 × 98,413.274 = 4,920.6637 → 4,920.66. Read back: 4,920.66 / 98,413.274 = 0.04999996… → 4,999,996,
    // at most one cent's worth less than 0.05, never more.
    const price = 9_841_327_400_000n;
    const text = convertQuantityText({ text: '0.05', from: 'COIN', to: 'USDC', price, step });
    expect(text).toBe('4,920.66');
    expect(quantityFromText({ text, unit: 'USDC', price, step })).toBe(4_999_996n);
  });

  it('should leave the text alone when the unit does not change', () => {
    expect(convertQuantityText({ text: '2.5', from: 'COIN', to: 'COIN', price: 98_000n * USD, step })).toBe('2.5');
  });

  it('should clear the field when there is no price to convert with', () => {
    expect(convertQuantityText({ text: '2', from: 'COIN', to: 'USDC', price: null, step })).toBe('');
  });

  it('should keep an empty field empty', () => {
    expect(convertQuantityText({ text: '', from: 'USDC', to: 'COIN', price: 98_000n * USD, step })).toBe('');
  });
});
