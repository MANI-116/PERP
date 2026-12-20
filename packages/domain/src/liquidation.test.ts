import { describe, expect, it } from 'bun:test';
import { liquidationPrice } from './liquidation';
import { initialMargin } from './margin';
import { coins, mmrPct, usd } from './testing';

/**
 * L1: Lp is where equity = maintenance margin. With q in base units (S = QTY_SCALE):
 *   IM + s·(Lp − E)·q/S = m·Lp·q/S
 *   long:  Lp = (E·q − IM·S) / (q·(1 − m))
 *   short: Lp = (E·q + IM·S) / (q·(1 + m))
 * R: a long's Lp rounds UP and a short's rounds DOWN, so the engine liquidates
 * at or before the exact boundary, never after it.
 */
describe('liquidationPrice worked examples (L1, R)', () => {
  it.each([
    // side, entry, qty, IM, mmr → Lp in 1e-8 USD
    // Long 1 @ 100, IM 10, m 0.5%: 90 / 0.995 = 90.452261306532… → ceil
    ['LONG', usd('100'), coins('1'), usd('10'), mmrPct('0.5'), 9_045_226_131n],
    // Short 1 @ 100, IM 10, m 0.5%: 110 / 1.005 = 109.452736318407… → floor
    ['SHORT', usd('100'), coins('1'), usd('10'), mmrPct('0.5'), 10_945_273_631n],
    // Long 2 @ 100, IM 20 (10x), m 0: Lp = (200 − 20) / 2 = 90 exactly
    ['LONG', usd('100'), coins('2'), usd('20'), 0n, usd('90')],
    // Short 4 @ 250, IM 200 (5x), m 0: Lp = (1000 + 200) / 4 = 300 exactly
    ['SHORT', usd('250'), coins('4'), usd('200'), 0n, usd('300')],
    // Design example: long BTC 98,412.5 at 10x, m 0.5%:
    // IM = 9,841.25; Lp = 88,571.25 / 0.995 = 89,016.331658291… → ceil
    ['LONG', usd('98412.5'), coins('1'), usd('9841.25'), mmrPct('0.5'), 8_901_633_165_830n],
    // Fractional long: 0.05 BTC @ 98,000, IM 490 (10x), m 0.5%:
    //   E·q/S = 4,900; (4,900 − 490) / (0.05 × 0.995) = 4,410 / 0.04975 = 88,643.216080402… → ceil
    ['LONG', usd('98000'), coins('0.05'), usd('490'), mmrPct('0.5'), 8_864_321_608_041n],
    // Fractional short: 0.3 ETH @ 3,420.5, IM 205.23 (5x), m 0.5%:
    //   (1,026.15 + 205.23) / (0.3 × 1.005) = 1,231.38 / 0.3015 = 4,084.17910447761… → floor
    ['SHORT', usd('3420.5'), coins('0.3'), usd('205.23'), mmrPct('0.5'), 408_417_910_447n],
  ] as const)('%s %p×%p IM %p mmr %p → %p', (side, entry, qty, im, mmr, expected) => {
    expect(liquidationPrice({ side, entry, qty, initialMargin: im, mmr })).toBe(expected);
  });

  it.each(['LONG', 'SHORT'] as const)(
    'should give a %s of 0.05 coin the same Lp as 1 coin at the same leverage (qty cancels)',
    (side) => {
      // Lp = E·(1 − s/L) / (1 − s·m) once IM = E·q/(S·L): q cancels. Both IMs divide exactly here.
      const entry = usd('98000');
      const lp = (qty: bigint) =>
        liquidationPrice({
          side,
          entry,
          qty,
          initialMargin: initialMargin({ entry, qty, leverage: 10n }),
          mmr: mmrPct('0.5'),
        });
      expect(lp(coins('0.05'))).toBe(lp(coins('1')));
      // Whole coin by hand, long: (98,000 − 9,800) / 0.995 = 88,643.216080402… → ceil (as above)
      if (side === 'LONG') expect(lp(coins('1'))).toBe(8_864_321_608_041n);
    },
  );

  it('should return 0 for a long whose margin covers the whole notional (it can never be liquidated)', () => {
    // 1x long with margin = notional: Lp = 0 / … = 0
    expect(
      liquidationPrice({ side: 'LONG', entry: usd('100'), qty: coins('1'), initialMargin: usd('100'), mmr: 5n }),
    ).toBe(0n);
  });

  it('should reject a zero quantity', () => {
    expect(() =>
      liquidationPrice({ side: 'LONG', entry: usd('100'), qty: 0n, initialMargin: usd('10'), mmr: 5n }),
    ).toThrow();
  });
});
