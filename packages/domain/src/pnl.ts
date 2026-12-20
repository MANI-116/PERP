import { sideSign, type Side } from './units';

/** P1: s·(mark − entry)·qty. */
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
  return sideSign(side) * (mark - entry) * qty;
}
