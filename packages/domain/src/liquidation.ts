import { ceilDiv, floorDiv } from './math';
import { MMR_SCALE, type Side } from './units';

export type LiquidationInput = {
  side: Side;
  entry: bigint;
  qty: bigint;
  initialMargin: bigint;
  /** per-mille */
  mmr: bigint;
};

/**
 * L1: the mark price where equity equals maintenance margin.
 *   long:  (E·q − IM) / (q·(1 − m))
 *   short: (E·q + IM) / (q·(1 + m))
 * R: a long rounds up and a short rounds down, so liquidation triggers at or
 * before the exact boundary. A long whose margin covers its notional returns 0.
 */
export function liquidationPrice({ side, entry, qty, initialMargin, mmr }: LiquidationInput): bigint {
  if (qty <= 0n) throw new Error('liquidationPrice: qty must be positive');
  if (side === 'LONG') {
    const numerator = (entry * qty - initialMargin) * MMR_SCALE;
    if (numerator <= 0n) return 0n;
    return ceilDiv(numerator, qty * (MMR_SCALE - mmr));
  }
  return floorDiv((entry * qty + initialMargin) * MMR_SCALE, qty * (MMR_SCALE + mmr));
}
