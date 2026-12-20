/**
 * Money maths for fractional quantities. One coin is QTY_SCALE base units, so
 *   order value = price × qty / QTY_SCALE      (USD × 1e8, rounded up, as the engine does)
 *   margin      = ceil(price × qty / (QTY_SCALE × leverage)) (M1, one rounding)
 *   PnL         = s·(mark − entry)·qty / QTY_SCALE, rounded down (against the trader)
 * The liquidation formula is the domain's, which scales the margin itself.
 */
import { initialMargin as domainMargin, liquidationPrice, notional, QTY_SCALE, sideSign, type Side } from '@repo/domain';

export { QTY_SCALE };

function ceilDiv(a: bigint, b: bigint): bigint {
  return a <= 0n ? -(-a / b) : (a + b - 1n) / b;
}

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a < 0n && q * b !== a ? q - 1n : q;
}

export function notionalOf(price: bigint, qty: bigint): bigint {
  return notional(price, qty);
}

export function marginFor(price: bigint, qty: bigint, leverage: bigint): bigint {
  return domainMargin({ entry: price, qty, leverage });
}

export function liquidationFor({
  side,
  entry,
  qty,
  initialMargin,
  mmr,
}: {
  side: Side;
  entry: bigint;
  qty: bigint;
  initialMargin: bigint;
  mmr: bigint;
}): bigint {
  // Equity = maintenance: IM + s·(Lp − E)·q/S = m·Lp·q/S. Times S, that is the domain's formula with IM·S.
  return liquidationPrice({ side, entry, qty, initialMargin, mmr });
}

export function pnlFor({ side, entry, mark, qty }: { side: Side; entry: bigint; mark: bigint; qty: bigint }): bigint {
  return floorDiv(sideSign(side) * (mark - entry) * qty, QTY_SCALE);
}
