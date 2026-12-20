/** The sentence under the crash simulator. Money in engine units (USD × 1e8), shown with 2 decimals. */
import { describe, expect, it } from 'bun:test';

import { crashSummary, joinNames } from './summary';

const USD = 100_000_000n;

describe('joinNames', () => {
  it.each([
    [['Bitcoin'], 'Bitcoin'],
    [['Bitcoin', 'Solana'], 'Bitcoin and Solana'],
    [['Bitcoin', 'Ethereum', 'Solana'], 'Bitcoin, Ethereum and Solana'],
  ])('should join %p as %p', (names, text) => {
    expect(joinNames(names)).toBe(text);
  });
});

describe('crashSummary', () => {
  it('should say there is nothing to move without positions', () => {
    expect(crashSummary({ positions: 0, liquidated: [], shortfall: 0n })).toBe('There are no open positions to move.');
  });

  it('should say a single position survives', () => {
    expect(crashSummary({ positions: 1, liquidated: [], shortfall: 0n })).toBe('Your position survives.');
  });

  it('should count the positions that survive', () => {
    expect(crashSummary({ positions: 3, liquidated: [], shortfall: 0n })).toBe('All 3 positions survive.');
  });

  it('should name one liquidated position and say nobody else pays when its margin covers the loss', () => {
    expect(crashSummary({ positions: 3, liquidated: ['Bitcoin'], shortfall: 0n })).toBe(
      'Bitcoin is liquidated. Its margin covers the loss, so nobody else pays.',
    );
  });

  it('should state a loss beyond the margin and that no insurance fund covers it yet', () => {
    // Shortfall 1,382.5 USD.
    expect(
      crashSummary({ positions: 3, liquidated: ['Bitcoin', 'Solana'], shortfall: 138_250_000_000n }),
    ).toBe(
      'Bitcoin and Solana are liquidated. The loss goes 1,382.50 USDC past their margin, and there is no insurance fund yet to cover it.',
    );
  });

  it('should use "its" for a single liquidated position past its margin', () => {
    expect(crashSummary({ positions: 1, liquidated: ['Solana'], shortfall: 5n * USD })).toBe(
      'Solana is liquidated. The loss goes 5.00 USDC past its margin, and there is no insurance fund yet to cover it.',
    );
  });
});
