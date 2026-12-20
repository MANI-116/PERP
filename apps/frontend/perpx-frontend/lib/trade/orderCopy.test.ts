/**
 * Words on the order card: the button, the help line, the line under the quantity and the reasons the button is off.
 * Every number comes from the values passed in; none is copied from the design's examples.
 */
import { describe, expect, it } from 'bun:test';

import { blockedReason, buttonLabel, helpLine, worthLine } from './orderCopy';

const USD = 100_000_000n;
const COIN = 100_000_000n;
const btc = { name: 'Bitcoin', ticker: 'BTC' };

describe('buttonLabel', () => {
  it('should name the side, quantity and coin for a market order', () => {
    expect(buttonLabel({ side: 'LONG', type: 'MARKET', qty: 5_000_000n, limitPrice: null, market: btc })).toBe(
      'Long 0.05 BTC',
    );
  });

  it('should add the whole-dollar limit price for a limit order', () => {
    expect(buttonLabel({ side: 'SHORT', type: 'LIMIT', qty: 2n * COIN, limitPrice: 98_000n * USD, market: btc })).toBe(
      'Short 2 BTC at 98,000',
    );
  });

  it('should group a large quantity', () => {
    expect(buttonLabel({ side: 'LONG', type: 'MARKET', qty: 1_500n * COIN, limitPrice: null, market: btc })).toBe(
      'Long 1,500 BTC',
    );
  });
});

describe('helpLine', () => {
  const base = { side: 'LONG' as const, market: btc, livePrice: 9_841_327_000_000n, marketable: false };

  it('should say a market order opens now at about the live price, in whole dollars', () => {
    // 98,413.27 → 98,413.
    expect(helpLine({ ...base, type: 'MARKET', limitPrice: null })).toBe('Opens now, at about 98,413.');
  });

  it('should explain a limit order that has no price yet', () => {
    expect(helpLine({ ...base, type: 'LIMIT', limitPrice: null })).toBe('Opens when Bitcoin reaches your price.');
  });

  it('should say a long limit below the market waits for a fall', () => {
    expect(helpLine({ ...base, type: 'LIMIT', limitPrice: 98_000n * USD })).toBe(
      'Waits until Bitcoin falls to 98,000. Cancel any time.',
    );
  });

  it('should say a short limit above the market waits for a rise', () => {
    expect(helpLine({ ...base, side: 'SHORT', type: 'LIMIT', limitPrice: 99_000n * USD })).toBe(
      'Waits until Bitcoin rises to 99,000. Cancel any time.',
    );
  });

  it('should say a marketable long limit fills now as a taker and the rest waits, as the engine does', () => {
    expect(helpLine({ ...base, type: 'LIMIT', limitPrice: 99_000n * USD, marketable: true })).toBe(
      'Sellers are already at 99,000 or lower, so it fills now as a taker, at 99,000 or better. Any part left over waits at your price.',
    );
  });

  it('should say a marketable short limit fills now against buyers', () => {
    expect(helpLine({ ...base, side: 'SHORT', type: 'LIMIT', limitPrice: 97_000n * USD, marketable: true })).toBe(
      'Buyers are already at 97,000 or higher, so it fills now as a taker, at 97,000 or better. Any part left over waits at your price.',
    );
  });

  it('should wait for a price before describing a market order', () => {
    expect(helpLine({ ...base, type: 'MARKET', limitPrice: null, livePrice: null })).toBe(
      'Opens now, at the best price.',
    );
  });
});

describe('worthLine', () => {
  it('should show the order value under a coin quantity', () => {
    // 0.05 × 98,000 = 4,900.00.
    expect(worthLine({ unit: 'COIN', qty: 5_000_000n, price: 98_000n * USD, market: btc })).toBe(
      'Worth 4,900.00 USDC',
    );
  });

  it('should show the coins under a USDC value', () => {
    // 4,920.63 USDC at 98,000 buys 0.05021051 BTC (rounded down).
    expect(worthLine({ unit: 'USDC', qty: 5_021_051n, price: 98_000n * USD, market: btc })).toBe(
      'About 0.05021051 BTC',
    );
  });

  it('should invite a quantity when nothing is entered', () => {
    expect(worthLine({ unit: 'COIN', qty: null, price: 98_000n * USD, market: btc })).toBe(
      'Choose how much Bitcoin to trade.',
    );
  });

  it('should not guess a value without a price', () => {
    expect(worthLine({ unit: 'COIN', qty: 2n * COIN, price: null, market: btc })).toBe('Waiting for a price.');
  });
});

describe('blockedReason', () => {
  it.each([
    [{ kind: 'no-quantity' }, 'Enter a quantity'],
    [{ kind: 'no-limit-price' }, 'Enter a limit price'],
    [{ kind: 'limit-not-whole' }, 'Use a whole-dollar limit price'],
    [{ kind: 'no-price' }, 'Waiting for a price'],
    [{ kind: 'leverage', max: 10n }, 'Leverage goes up to 10x here'],
    [{ kind: 'below-minimum', min: 1n }, 'Trade at least 0.00000001 BTC'],
    [{ kind: 'insufficient', available: 1n, needed: 2n }, 'Not enough USDC'],
  ] as const)('should describe %p', (problem, text) => {
    expect(blockedReason(problem, 'LONG', btc)).toBe(text);
  });

  it('should name the missing side of the book', () => {
    expect(blockedReason({ kind: 'no-liquidity' }, 'LONG', btc)).toBe('No sellers right now');
    expect(blockedReason({ kind: 'no-liquidity' }, 'SHORT', btc)).toBe('No buyers right now');
  });

  it('should be null when nothing is wrong', () => {
    expect(blockedReason(null, 'LONG', btc)).toBeNull();
  });
});
