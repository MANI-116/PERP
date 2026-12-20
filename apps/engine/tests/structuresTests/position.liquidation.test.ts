/**
 * L7: the engine's Position uses the shared @repo/domain liquidationPrice, so
 * the UI preview and the engine can never disagree. R: rounding is conservative.
 */
import { describe, expect, it } from 'bun:test';
import { liquidationPrice, MMR_SCALE } from '@repo/domain';
import { aPosition, forAll, mmrPct, randomBigInt, toEnginePosition, usd } from '../support';

describe('Position liquidation price', () => {
  it("should round a long's liquidation price up (old engine truncated it down)", () => {
    // Long 1 @ 100, IM 10, m 0.5%: exact Lp = 90 / 0.995 = 90.4522613065… USD = 9_045_226_130.65… units.
    // The old engine truncated to 9_045_226_130. At that price equity is already below maintenance:
    //   equity = 10 + (90.4522613 − 100) = 0.4522613 USD;  maintenance = 0.5% × 90.4522613 = 0.45226130… USD
    // so the position sat 1 unit inside the liquidation zone without being liquidated.
    const p = toEnginePosition(
      aPosition().long().entry(usd('100')).qty(1n).margin(usd('10')).mmr(mmrPct('0.5')).build(),
    );
    expect(p.liquidationPrice).toBe(9_045_226_131n);

    const oldLp = 9_045_226_130n;
    const surplusAtOld = (usd('10') + (oldLp - usd('100'))) * MMR_SCALE - 5n * oldLp; // (equity − maintenance)·1000
    expect(surplusAtOld).toBeLessThan(0n);
  });

  it("should round a short's liquidation price down", () => {
    // Short 1 @ 100, IM 10, m 0.5%: 110 / 1.005 = 109.4527363184… → 10_945_273_631
    const p = toEnginePosition(
      aPosition().short().entry(usd('100')).qty(1n).margin(usd('10')).mmr(mmrPct('0.5')).build(),
    );
    expect(p.liquidationPrice).toBe(10_945_273_631n);
  });

  it('should agree with the shared domain function for any position (L7)', () => {
    forAll(
      77,
      500,
      (next) => ({
        side: next() < 0.5 ? ('LONG' as const) : ('SHORT' as const),
        entry: randomBigInt(next, usd('1'), usd('100000')),
        qty: randomBigInt(next, 1n, 100n),
        lev: randomBigInt(next, 1n, 50n),
        mmr: randomBigInt(next, 1n, 9n),
      }),
      ({ side, entry, qty, lev, mmr }) => {
        const data = aPosition()
          [side === 'LONG' ? 'long' : 'short']()
          .entry(entry)
          .qty(qty)
          .leverage(lev)
          .mmr(mmr)
          .build();
        const position = toEnginePosition(data);
        expect(position.liquidationPrice).toBe(
          liquidationPrice({ side, entry, qty, initialMargin: data.initialMargin, mmr }),
        );
        position.setLiquidationPrice();
        expect(position.liquidationPrice).toBe(
          liquidationPrice({ side, entry, qty, initialMargin: data.initialMargin, mmr }),
        );
      },
    );
  });
});
