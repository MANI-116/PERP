/**
 * Money maths for fractional quantities. One coin is QTY_SCALE base units, so
 *   order value = price × qty / QTY_SCALE      (USD × 1e8, rounded down)
 *   margin      = ceil(order value / leverage) (M1)
 *   PnL         = s·(mark − entry)·qty / QTY_SCALE, rounded down (against the trader)
 * The liquidation formula is the domain's, with the margin brought to the same scale as entry × qty.
 */
import { liquidationPrice, sideSign, type Side } from '@repo/domain';

// TODO: import QTY_SCALE from '@repo/domain' once the engine change that adds it is merged (same name and value).
export const QTY_SCALE = 100_000_000n;

function ceilDiv(a: bigint, b: bigint): bigint {
  return a <= 0n ? -(-a / b) : (a + b - 1n) / b;
}

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a < 0n && q * b !== a ? q - 1n : q;
}

export function notionalOf(price: bigint, qty: bigint): bigint {
  return (price * qty) / QTY_SCALE;
}

export function marginFor(price: bigint, qty: bigint, leverage: bigint): bigint {
  return ceilDiv(notionalOf(price, qty), leverage);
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
  return liquidationPrice({ side, entry, qty, initialMargin: initialMargin * QTY_SCALE, mmr });
}

export function pnlFor({ side, entry, mark, qty }: { side: Side; entry: bigint; mark: bigint; qty: bigint }): bigint {
  return floorDiv(sideSign(side) * (mark - entry) * qty, QTY_SCALE);
}
