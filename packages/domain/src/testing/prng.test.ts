import { describe, expect, it } from 'bun:test';
import { mulberry32, randomBigInt } from './prng';

describe('mulberry32', () => {
  it('should produce the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('should produce values in [0, 1)', () => {
    const next = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('should differ across seeds', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe('randomBigInt', () => {
  it('should stay inside the inclusive range', () => {
    const next = mulberry32(3);
    for (let i = 0; i < 1000; i++) {
      const v = randomBigInt(next, 10n, 20n);
      expect(v >= 10n && v <= 20n).toBe(true);
    }
  });
});
