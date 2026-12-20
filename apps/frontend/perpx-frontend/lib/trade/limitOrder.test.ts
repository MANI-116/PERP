/**
 * Market and limit order rules that follow the engine (docs/testing-strategy.md, invariants O6–O8).
 * Engine units: prices are USD × 1e8. Expected values are worked out by hand beside each case.
 */
import { describe, expect, it } from 'bun:test';

import { defaultLimitPrice, isMarketable, isWholeDollar, marketLockPrice } from './limitOrder';

const USD = 100_000_000n;
const book = { bestBid: 97_990n * USD, bestAsk: 98_000n * USD };

describe('defaultLimitPrice', () => {
  it('should sit 0.1% below the market, in whole dollars, for a long', () => {
    // Offset floor(98,413.27 × 0.1%) = floor(98.41) = 98 USD. Long: floor(98,413.27) − 98 = 98,315.
    expect(defaultLimitPrice('LONG', 9_841_327_000_000n)).toBe(98_315n * USD);
  });

  it('should sit 0.1% above the market, in whole dollars, for a short', () => {
    // Offset 98 USD. Short: ceil(98,413.27) + 98 = 98,414 + 98 = 98,512.
    expect(defaultLimitPrice('SHORT', 9_841_327_000_000n)).toBe(98_512n * USD);
  });

  it('should not round a whole-dollar market price', () => {
    // Offset 98. Long 98,000 − 98 = 97,902; short 98,000 + 98 = 98,098.
    expect(defaultLimitPrice('LONG', 98_000n * USD)).toBe(97_902n * USD);
    expect(defaultLimitPrice('SHORT', 98_000n * USD)).toBe(98_098n * USD);
  });

  it('should keep at least a one-dollar gap for a cheap coin', () => {
    // 3.40 × 0.1% = 0.0034 → offset at least 1. Long floor(3.40) − 1 = 2; short ceil(3.40) + 1 = 5.
    expect(defaultLimitPrice('LONG', 340_000_000n)).toBe(2n * USD);
    expect(defaultLimitPrice('SHORT', 340_000_000n)).toBe(5n * USD);
  });

  it('should leave a long empty when no whole-dollar price below the market exists', () => {
    // 1.50: floor(1.50) − 1 = 0, and the API needs a positive whole-dollar price.
    expect(defaultLimitPrice('LONG', 150_000_000n)).toBeNull();
  });

  it('should be empty without a market price', () => {
    expect(defaultLimitPrice('SHORT', null)).toBeNull();
  });
});

describe('isMarketable', () => {
  // The engine matches a long limit against every ask at or below its price (askstree.ts getBestAsks: askPrice <= price),
  // and a short limit against every bid at or above it.
  it('should fill now when a long limit is exactly at the best ask', () => {
    expect(isMarketable('LONG', 98_000n * USD, book, null)).toBe(true);
  });

  it('should wait when a long limit is one dollar under the best ask', () => {
    expect(isMarketable('LONG', 97_999n * USD, book, null)).toBe(false);
  });

  it('should fill now when a short limit is exactly at the best bid', () => {
    expect(isMarketable('SHORT', 97_990n * USD, book, null)).toBe(true);
  });

  it('should wait when a short limit is one dollar over the best bid', () => {
    expect(isMarketable('SHORT', 97_991n * USD, book, null)).toBe(false);
  });

  it('should wait when there is nobody on the other side of the book', () => {
    expect(isMarketable('LONG', 1_000_000n * USD, { bestBid: book.bestBid, bestAsk: null }, 98_000n * USD)).toBe(false);
  });

  it('should compare with the live price until the book has loaded', () => {
    // Long at 98,000 with the last trade at 97,950: the price is already below the limit.
    expect(isMarketable('LONG', 98_000n * USD, null, 97_950n * USD)).toBe(true);
    expect(isMarketable('SHORT', 98_000n * USD, null, 97_950n * USD)).toBe(false);
  });

  it('should not call anything marketable without any price', () => {
    expect(isMarketable('LONG', 98_000n * USD, null, null)).toBe(false);
  });
});

describe('marketLockPrice', () => {
  // The engine locks a market order's margin at the best opposite price ± 5% (market.ts getSellEstimate / getBuyEstimate).
  it('should be the best ask plus 5% for a long', () => {
    // 98,000 + 98,000 × 5 / 100 = 98,000 + 4,900 = 102,900.
    expect(marketLockPrice('LONG', book, null)).toBe(102_900n * USD);
  });

  it('should be the best bid minus 5% for a short', () => {
    // 97,990 − 97,990 × 5 / 100 = 97,990 − 4,899.5 = 93,090.5.
    expect(marketLockPrice('SHORT', book, null)).toBe(9_309_050_000_000n);
  });

  it('should use the live price until the book has loaded', () => {
    // 100 + 5 = 105.
    expect(marketLockPrice('LONG', null, 100n * USD)).toBe(105n * USD);
  });

  it('should be null when the book has nobody to trade with', () => {
    expect(marketLockPrice('LONG', { bestBid: book.bestBid, bestAsk: null }, 98_000n * USD)).toBeNull();
  });
});

describe('isWholeDollar', () => {
  it('should accept a whole-dollar price and refuse cents, because the API takes whole USD', () => {
    expect(isWholeDollar(98_000n * USD)).toBe(true);
    expect(isWholeDollar(98_000n * USD + 50_000_000n)).toBe(false);
  });
});
