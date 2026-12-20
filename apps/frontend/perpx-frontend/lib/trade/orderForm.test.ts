/**
 * How the order card's typed values change when the trader switches type, side, unit or picks a book price
 * (docs/testing-strategy.md, U4 and U7). A price the trader typed is never overwritten.
 */
import { describe, expect, it } from 'bun:test';

import { chooseSide, chooseType, chooseUnit, INITIAL_ORDER_FORM, pickBookPrice, typeLimitPrice } from './orderForm';
import { quantityStep } from './quantity';

const USD = 100_000_000n;
const market = 98_000n * USD;
const step = quantityStep();

describe('chooseType', () => {
  it('should start as a market order', () => {
    expect(INITIAL_ORDER_FORM.type).toBe('MARKET');
  });

  it('should fill an empty limit price just below the market for a long', () => {
    // 98,000 − 98 (0.1%) = 97,902.
    const next = chooseType(INITIAL_ORDER_FORM, 'LIMIT', market);
    expect(next.type).toBe('LIMIT');
    expect(next.limitText).toBe('97,902');
    expect(next.limitTyped).toBe(false);
  });

  it('should fill an empty limit price just above the market for a short', () => {
    // 98,000 + 98 = 98,098.
    const next = chooseType({ ...INITIAL_ORDER_FORM, side: 'SHORT' }, 'LIMIT', market);
    expect(next.limitText).toBe('98,098');
  });

  it('should keep a typed price when switching to market and back', () => {
    const typed = typeLimitPrice(chooseType(INITIAL_ORDER_FORM, 'LIMIT', market), '95000');
    const back = chooseType(chooseType(typed, 'MARKET', market), 'LIMIT', market);
    expect(back.limitText).toBe('95000');
  });

  it('should leave the price empty when there is no market price yet', () => {
    expect(chooseType(INITIAL_ORDER_FORM, 'LIMIT', null).limitText).toBe('');
  });
});

describe('chooseSide', () => {
  it('should move a filled-in default price to the other side of the market', () => {
    const long = chooseType(INITIAL_ORDER_FORM, 'LIMIT', market);
    expect(chooseSide(long, 'SHORT', market).limitText).toBe('98,098');
  });

  it('should keep a typed price when the side changes', () => {
    const typed = typeLimitPrice(chooseType(INITIAL_ORDER_FORM, 'LIMIT', market), '95000');
    const short = chooseSide(typed, 'SHORT', market);
    expect(short.side).toBe('SHORT');
    expect(short.limitText).toBe('95000');
  });
});

describe('pickBookPrice', () => {
  it('should select limit and use the picked price as a typed one', () => {
    const next = pickBookPrice(INITIAL_ORDER_FORM, '97990');
    expect(next.type).toBe('LIMIT');
    expect(next.limitText).toBe('97990');
    expect(next.limitTyped).toBe(true);
  });
});

describe('chooseUnit', () => {
  it('should convert the typed quantity so the order stays the same (U7)', () => {
    // 0.05 × 98,000 = 4,900.00 USDC, and 4,900 / 98,000 = 0.05 back.
    const usdc = chooseUnit({ ...INITIAL_ORDER_FORM, qtyText: '0.05' }, 'USDC', market, step);
    expect(usdc.unit).toBe('USDC');
    expect(usdc.qtyText).toBe('4,900.00');
    expect(chooseUnit(usdc, 'COIN', market, step).qtyText).toBe('0.05');
  });
});
