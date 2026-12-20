import { describe, expect, it } from 'bun:test';
import { liquidationPrice } from './liquidation';
import { initialMargin, isSolventAtOpen, maxLeverage } from './margin';
import { MMR_SCALE, QTY_SCALE, sideSign, type Side } from './units';
import { ceilDiv } from './math';
import { forAll, randomBigInt, usd } from './testing';

type Case = { side: Side; entry: bigint; qty: bigint; leverage: bigint; mmr: bigint; im: bigint };

function genCase(next: () => number): Case {
  const side: Side = next() < 0.5 ? 'LONG' : 'SHORT';
  const mmr = randomBigInt(next, 1n, 100n); // 0.1% … 10%
  const leverage = randomBigInt(next, 1n, maxLeverage(mmr));
  const entry = randomBigInt(next, usd('0.01'), usd('150000'));
  // Base units: from one unit up to 1,000 coins, so fractional sizes dominate.
  const qty = randomBigInt(next, 1n, 1000n * QTY_SCALE);
  return { side, entry, qty, leverage, mmr, im: initialMargin({ entry, qty, leverage }) };
}

/**
 * Equity minus maintenance at price P, scaled by QTY_SCALE·MMR_SCALE so it stays an exact integer:
 *   (IM·Q + s·(P − E)·q)·M − m·P·q      (q in base units, Q = QTY_SCALE, M = MMR_SCALE)
 */
function surplus(c: Case, price: bigint, im = c.im): bigint {
  const equityQ = im * QTY_SCALE + sideSign(c.side) * (price - c.entry) * c.qty;
  return equityQ * MMR_SCALE - c.mmr * price * c.qty;
}

const RUNS = 2000;

describe('liquidation properties', () => {
  it('L1 + R: equity ≥ maintenance at Lp, and below it one unit past Lp', () => {
    forAll(101, RUNS, genCase, (c) => {
      const lp = liquidationPrice({ side: c.side, entry: c.entry, qty: c.qty, initialMargin: c.im, mmr: c.mmr });
      if (lp === 0n) return; // fully collateralized long: never liquidated
      expect(surplus(c, lp)).toBeGreaterThanOrEqual(0n);
      const past = c.side === 'LONG' ? lp - 1n : lp + 1n;
      expect(surplus(c, past)).toBeLessThan(0n);
    });
  });

  it('L2: a long liquidates below entry and a short above it', () => {
    forAll(202, RUNS, genCase, (c) => {
      if (!isSolventAtOpen({ entry: c.entry, qty: c.qty, initialMargin: c.im, mmr: c.mmr })) return;
      const lp = liquidationPrice({ side: c.side, entry: c.entry, qty: c.qty, initialMargin: c.im, mmr: c.mmr });
      if (c.side === 'LONG') expect(lp).toBeLessThan(c.entry);
      else expect(lp).toBeGreaterThan(c.entry);
    });
  });

  it('L3: adding margin moves Lp away from entry', () => {
    forAll(303, RUNS, genCase, (c) => {
      // Lp moves by extra·Q/q·M/(M ± m) per margin unit, so adding at least 2·ceil(q/Q) units
      // shifts the exact Lp by more than one price unit (deterministic, so the seed reproduces).
      const extra = 2n * ceilDiv(c.qty, QTY_SCALE) + c.im / 2n;
      const before = liquidationPrice({ side: c.side, entry: c.entry, qty: c.qty, initialMargin: c.im, mmr: c.mmr });
      const after = liquidationPrice({
        side: c.side,
        entry: c.entry,
        qty: c.qty,
        initialMargin: c.im + extra,
        mmr: c.mmr,
      });
      if (c.side === 'LONG') {
        if (before === 0n) return;
        expect(after).toBeLessThan(before);
      } else {
        expect(after).toBeGreaterThan(before);
      }
    });
  });

  it('L4: higher leverage moves Lp towards entry', () => {
    forAll(404, RUNS, genCase, (c) => {
      const max = maxLeverage(c.mmr);
      if (c.leverage >= max) return;
      const higher = c.leverage + 1n;
      const lpLow = liquidationPrice({ side: c.side, entry: c.entry, qty: c.qty, initialMargin: c.im, mmr: c.mmr });
      const lpHigh = liquidationPrice({
        side: c.side,
        entry: c.entry,
        qty: c.qty,
        mmr: c.mmr,
        initialMargin: initialMargin({ entry: c.entry, qty: c.qty, leverage: higher }),
      });
      if (c.side === 'LONG') expect(lpHigh).toBeGreaterThanOrEqual(lpLow);
      else expect(lpHigh).toBeLessThanOrEqual(lpLow);
    });
  });
});
