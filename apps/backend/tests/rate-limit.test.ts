import { describe, expect, it } from 'bun:test';
import { createRateLimiter } from '../src/rateLimit';

describe('createRateLimiter', () => {
  it('should allow up to the limit within the window, then refuse', () => {
    const allow = createRateLimiter({ limit: 3, windowMs: 1_000, now: () => 0 });

    expect([allow('a'), allow('a'), allow('a'), allow('a')]).toEqual([true, true, true, false]);
  });

  it('should count each key separately', () => {
    const allow = createRateLimiter({ limit: 1, windowMs: 1_000, now: () => 0 });

    expect(allow('a')).toBe(true);
    expect(allow('b')).toBe(true);
    expect(allow('a')).toBe(false);
  });

  it('should allow again once the oldest request leaves the window', () => {
    let now = 0;
    const allow = createRateLimiter({ limit: 2, windowMs: 1_000, now: () => now });
    allow('a');
    now = 500;
    allow('a');

    now = 999;
    expect(allow('a')).toBe(false);
    now = 1_000;
    expect(allow('a')).toBe(true);
    // The request at 500 is still inside the window.
    expect(allow('a')).toBe(false);
  });

  it('should not count refused requests', () => {
    let now = 0;
    const allow = createRateLimiter({ limit: 1, windowMs: 1_000, now: () => now });
    allow('a');
    now = 900;
    allow('a');

    now = 1_000;
    expect(allow('a')).toBe(true);
  });
});
