import { describe, expect, it } from 'bun:test';
import { liquidationPrice } from './liquidation';
import { mmrPct, usd } from './testing';

/**
 * L1: Lp is where equity = maintenance margin.
 *   long:  Lp = (E·q − IM) / (q·(1 − m))
 *   short: Lp = (E·q + IM) / (q·(1 + m))
 * R: a long's Lp rounds UP and a short's rounds DOWN, so the engine liquidates
 * at or before the exact boundary, never after it.
 */
describe('liquidationPrice worked examples (L1, R)', () => {
  it.each([
    // side, entry, qty, IM, mmr → Lp in 1e-8 USD
    // Long 1 @ 100, IM 10, m 0.5%: 90 / 0.995 = 90.452261306532… → ceil
    ['LONG', usd('100'), 1n, usd('10'), mmrPct('0.5'), 9_045_226_131n],
    // Short 1 @ 100, IM 10, m 0.5%: 110 / 1.005 = 109.452736318407… → floor
    ['SHORT', usd('100'), 1n, usd('10'), mmrPct('0.5'), 10_945_273_631n],
    // Long 2 @ 100, IM 20 (10x), m 0: Lp = (200 − 20) / 2 = 90 exactly
    ['LONG', usd('100'), 2n, usd('20'), 0n, usd('90')],
    // Short 4 @ 250, IM 200 (5x), m 0: Lp = (1000 + 200) / 4 = 300 exactly
    ['SHORT', usd('250'), 4n, usd('200'), 0n, usd('300')],
    // Design example: long BTC 98,412.5 at 10x, m 0.5%:
    // IM = 9,841.25; Lp = 88,571.25 / 0.995 = 89,016.331658291… → ceil
    ['LONG', usd('98412.5'), 1n, usd('9841.25'), mmrPct('0.5'), 8_901_633_165_830n],
  ] as const)('%s %p×%p IM %p mmr %p → %p', (side, entry, qty, im, mmr, expected) => {
    expect(liquidationPrice({ side, entry, qty, initialMargin: im, mmr })).toBe(expected);
  });

  it('should return 0 for a long whose margin covers the whole notional (it can never be liquidated)', () => {
    // 1x long with margin = notional: Lp = 0 / … = 0
    expect(liquidationPrice({ side: 'LONG', entry: usd('100'), qty: 1n, initialMargin: usd('100'), mmr: 5n })).toBe(0n);
  });

  it('should reject a zero quantity', () => {
    expect(() =>
      liquidationPrice({ side: 'LONG', entry: usd('100'), qty: 0n, initialMargin: usd('10'), mmr: 5n }),
    ).toThrow();
  });
});
