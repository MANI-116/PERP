import { describe, expect, it } from 'bun:test';

import { filterMarkets, sparklinePath, thinPoints } from './markets';

const ROWS = [
  { name: 'Bitcoin', ticker: 'BTC' },
  { name: 'Ethereum', ticker: 'ETH' },
  { name: 'Solana', ticker: 'SOL' },
  { name: 'Dogecoin', ticker: 'DOGE' },
];

describe('filterMarkets', () => {
  it('should keep every market for an empty or blank search', () => {
    expect(filterMarkets(ROWS, '')).toEqual(ROWS);
    expect(filterMarkets(ROWS, '   ')).toEqual(ROWS);
  });

  it('should match the ticker whatever the case', () => {
    expect(filterMarkets(ROWS, 'eth').map((r) => r.ticker)).toEqual(['ETH']);
    expect(filterMarkets(ROWS, 'Sol').map((r) => r.ticker)).toEqual(['SOL']);
  });

  it('should match part of the name whatever the case', () => {
    expect(filterMarkets(ROWS, 'COIN').map((r) => r.ticker)).toEqual(['BTC', 'DOGE']);
    expect(filterMarkets(ROWS, 'bitc').map((r) => r.ticker)).toEqual(['BTC']);
  });

  it('should ignore spaces around the search', () => {
    expect(filterMarkets(ROWS, '  doge ').map((r) => r.ticker)).toEqual(['DOGE']);
  });

  it('should return nothing when nothing matches', () => {
    expect(filterMarkets(ROWS, 'xyz')).toEqual([]);
  });

  it('should keep the original order', () => {
    // Bitcoin, Solana and Dogecoin contain an o; Ethereum does not.
    expect(filterMarkets(ROWS, 'o').map((r) => r.ticker)).toEqual(['BTC', 'SOL', 'DOGE']);
  });
});

describe('thinPoints', () => {
  it('should leave a short series alone', () => {
    expect(thinPoints([1, 2, 3], 5)).toEqual([1, 2, 3]);
  });

  it('should keep exactly max points, always the first and the last', () => {
    const values = Array.from({ length: 100 }, (_, i) => i);

    const thinned = thinPoints(values, 5);

    expect(thinned).toHaveLength(5);
    expect(thinned[0]).toBe(0);
    expect(thinned.at(-1)).toBe(99);
  });

  it('should pick evenly spaced points', () => {
    // 9 points into 5: indices 0, 2, 4, 6, 8.
    expect(thinPoints([10, 11, 12, 13, 14, 15, 16, 17, 18], 5)).toEqual([10, 12, 14, 16, 18]);
  });

  it('should keep the order of time', () => {
    const thinned = thinPoints(Array.from({ length: 50 }, (_, i) => i), 7);

    expect([...thinned].sort((a, b) => a - b)).toEqual(thinned);
  });

  it('should handle an empty series and a single point', () => {
    expect(thinPoints([], 5)).toEqual([]);
    expect(thinPoints([7], 5)).toEqual([7]);
  });

  it('should keep both ends when asked for two points', () => {
    expect(thinPoints([1, 2, 3, 4], 2)).toEqual([1, 4]);
  });
});

describe('sparklinePath', () => {
  it('should span the width, with the highest value at the top and the lowest at the bottom', () => {
    expect(sparklinePath([1, 3, 2], 1000, 100)).toBe('M0 100L500 0L1000 50');
  });

  it('should draw a flat line through the middle when the price did not move', () => {
    expect(sparklinePath([5, 5, 5], 1000, 100)).toBe('M0 50L500 50L1000 50');
  });

  it('should draw nothing for fewer than two points', () => {
    expect(sparklinePath([5], 1000, 100)).toBe('');
  });
});
