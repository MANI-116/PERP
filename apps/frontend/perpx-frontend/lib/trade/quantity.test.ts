/**
 * Quantity field maths (docs/testing-strategy.md, invariants U1, U7, R).
 * Every expected value is worked out by hand in the comment beside it. Engine units: prices and money are
 * USD × 1e8; quantity is whole coins, because the engine's qty is an unscaled integer (known issue 2).
 */
import { describe, expect, it } from 'bun:test';

import {
  convertQuantityText,
  orderValue,
  parseQuantity,
  quantityForValue,
  quantityFromText,
  quantityRules,
} from './quantity';

const USD = 100_000_000n;
const rules = quantityRules();

describe('quantityRules', () => {
  it("should use the engine's one whole coin as the minimum and the step (known issue 2)", () => {
    expect(rules).toEqual({ min: 1n, step: 1n });
  });
});

describe('parseQuantity', () => {
  it.each([
    ['2', 2n],
    ['1,000', 1_000n],
    [' 3 ', 3n],
  ])('should read %p coins exactly', (text, expected) => {
    expect(parseQuantity(text, rules)).toBe(expected);
  });

  it.each([
    // 2.9 coins at a 1-coin step: floor(2.9) = 2, never 3, so the order never goes over budget (R).
    ['2.9', 2n],
    // 0.5 coins is below one step: floor(0.5) = 0, which the order card reports as below the minimum.
    ['0.5', 0n],
  ])('should round %p down to the step', (text, expected) => {
    expect(parseQuantity(text, rules)).toBe(expected);
  });

  it.each(['', '  ', 'abc', '-1', '1e3'])('should treat %p as nothing entered', (text) => {
    expect(parseQuantity(text, rules)).toBeNull();
  });
});

describe('quantityForValue', () => {
  it('should buy exactly two coins when the value is exactly two prices', () => {
    // 196,000 / 98,000 = 2.
    expect(quantityForValue(196_000n * USD, 98_000n * USD, rules)).toBe(2n);
  });

  it('should round down when the value is one engine unit short of the next coin (U1, R)', () => {
    // (196,000 − 0.00000001) / 98,000 = 1.99999999… → floor 1.
    expect(quantityForValue(196_000n * USD - 1n, 98_000n * USD, rules)).toBe(1n);
  });

  it('should give zero coins when the value is less than one coin', () => {
    // 4,920.63 / 98,000 = 0.0502… → floor 0.
    expect(quantityForValue(492_063_000_000n, 98_000n * USD, rules)).toBe(0n);
  });

  it('should give zero coins without a price', () => {
    expect(quantityForValue(1_000n * USD, 0n, rules)).toBe(0n);
  });
});

describe('orderValue', () => {
  it('should be quantity times price', () => {
    // 2 × 98,000 = 196,000 USD.
    expect(orderValue(2n, 98_000n * USD)).toBe(196_000n * USD);
  });
});

describe('quantityFromText', () => {
  it('should read coins directly in the coin unit', () => {
    expect(quantityFromText({ text: '3', unit: 'COIN', price: 98_000n * USD, rules })).toBe(3n);
  });

  it('should convert a USDC value to whole coins, rounded down, in the USDC unit (U1)', () => {
    // 150,000 / 98,000 = 1.53 → 1 coin; its order value 98,000 never exceeds the 150,000 typed.
    expect(quantityFromText({ text: '150,000', unit: 'USDC', price: 98_000n * USD, rules })).toBe(1n);
  });

  it('should be null when nothing is typed', () => {
    expect(quantityFromText({ text: '', unit: 'USDC', price: 98_000n * USD, rules })).toBeNull();
  });
});

describe('convertQuantityText', () => {
  it('should show the order value when switching from coins to USDC (U7)', () => {
    // 2 × 98,000 = 196,000.00.
    expect(convertQuantityText({ text: '2', from: 'COIN', to: 'USDC', price: 98_000n * USD, rules })).toBe(
      '196,000.00',
    );
  });

  it('should show the whole coins the value buys when switching from USDC to coins (U7)', () => {
    // floor(150,000 / 98,000) = 1.
    expect(convertQuantityText({ text: '150,000', from: 'USDC', to: 'COIN', price: 98_000n * USD, rules })).toBe(
      '1',
    );
  });

  it('should round the USDC value up to the cent so switching back keeps the same quantity (U7)', () => {
    // 1 × 98,413.274 = 98,413.274 → shown as 98,413.28 (up). Rounding to 98,413.27 would read back as
    // floor(98,413.27 / 98,413.274) = 0 coins and change the order.
    const price = 9_841_327_400_000n;
    const text = convertQuantityText({ text: '1', from: 'COIN', to: 'USDC', price, rules });
    expect(text).toBe('98,413.28');
    expect(quantityFromText({ text, unit: 'USDC', price, rules })).toBe(1n);
  });

  it('should leave the text alone when the unit does not change', () => {
    expect(convertQuantityText({ text: '2.5', from: 'COIN', to: 'COIN', price: 98_000n * USD, rules })).toBe('2.5');
  });

  it('should clear the field when there is no price to convert with', () => {
    expect(convertQuantityText({ text: '2', from: 'COIN', to: 'USDC', price: null, rules })).toBe('');
  });

  it('should keep an empty field empty', () => {
    expect(convertQuantityText({ text: '', from: 'USDC', to: 'COIN', price: 98_000n * USD, rules })).toBe('');
  });
});
