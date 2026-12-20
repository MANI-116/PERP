import { ceilDiv, floorDiv } from './math';
import { QTY_SCALE, sideSign, type Side } from './units';

/**
 * P1: s·(mark − entry)·qty / QTY_SCALE, rounded down (towards −∞).
 * Rounds against the trader: a gain under one unit is not shown, a loss under one unit counts in full.
 */
export function unrealizedPnl({
  side,
  entry,
  mark,
  qty,
}: {
  side: Side;
  entry: bigint;
  mark: bigint;
  qty: bigint;
}): bigint {
  return floorDiv(sideSign(side) * (mark - entry) * qty, QTY_SCALE);
}

/**
 * P2: the cost basis released when `closeQty` of a `qty` position with cost basis `basis` is closed.
 * Rounded against the trader: a long releases more basis (up), a short less (down).
 * Closing the whole position releases the whole basis, so a position's basis is used exactly once.
 */
export function closeBasis({
  side,
  basis,
  qty,
  closeQty,
}: {
  side: Side;
  basis: bigint;
  qty: bigint;
  closeQty: bigint;
}): bigint {
  if (qty <= 0n || closeQty <= 0n || closeQty > qty) throw new Error('closeBasis: need 0 < closeQty ≤ qty');
  if (closeQty === qty) return basis;
  return side === 'LONG' ? ceilDiv(basis * closeQty, qty) : floorDiv(basis * closeQty, qty);
}

/**
 * P2: realized PnL of a close, s·(exit notional − released basis). Exact: no rounding of its own.
 * Both sides of the same fills realize exactly opposite amounts (C1).
 */
export function realizedPnl({
  side,
  basis,
  exitNotional,
}: {
  side: Side;
  basis: bigint;
  exitNotional: bigint;
}): bigint {
  return sideSign(side) * (exitNotional - basis);
}
