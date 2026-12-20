import { ceilDiv, floorDiv } from './math';
import { MMR_SCALE, QTY_SCALE, type Side } from './units';

export type LiquidationInput = {
  side: Side;
  entry: bigint;
  /** base units */
  qty: bigint;
  initialMargin: bigint;
  /** per-mille */
  mmr: bigint;
};

/**
 * L1: the mark price where equity equals maintenance margin. With q in base units, S = QTY_SCALE:
 *   IM + s·(Lp − E)·q/S = m·Lp·q/S
 *   long:  Lp = (E·q − IM·S) / (q·(1 − m))
 *   short: Lp = (E·q + IM·S) / (q·(1 + m))
 *
 * Quantity cancels: with IM = E·q/(S·L), E·q ∓ IM·S = q·E·(1 ∓ 1/L), so
 *   Lp = E·(1 ∓ 1/L) / (1 ∓ m)
 * and a 0.05-coin position liquidates at the same price as a 1-coin position at the same leverage.
 *
 * R: a long rounds up and a short rounds down, so liquidation triggers at or
 * before the exact boundary. A long whose margin covers its notional returns 0.
 */
export function liquidationPrice({ side, entry, qty, initialMargin, mmr }: LiquidationInput): bigint {
  if (qty <= 0n) throw new Error('liquidationPrice: qty must be positive');
  if (side === 'LONG') {
    const numerator = (entry * qty - initialMargin * QTY_SCALE) * MMR_SCALE;
    if (numerator <= 0n) return 0n;
    return ceilDiv(numerator, qty * (MMR_SCALE - mmr));
  }
  return floorDiv((entry * qty + initialMargin * QTY_SCALE) * MMR_SCALE, qty * (MMR_SCALE + mmr));
}
