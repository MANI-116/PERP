/**
 * Quantity in base units: 1 coin = QTY_SCALE units, so 0.05 BTC is 5,000,000. Prices and money are USD × 1e8.
 *   notional = price × qty / QTY_SCALE
 *   IM       = ceil(notional / leverage)                (M1, rounded up)
 *   PnL      = s·(mark − entry)·qty / QTY_SCALE         (P1, rounded towards −∞: against the trader, R)
 * The liquidation price is the domain's, which scales the margin itself. Worked examples: units.test.ts.
 */
import { liquidationPrice, QTY_SCALE, sideSign, type Side } from '@repo/domain';

import { formatUnits } from '@/lib/format';

export { QTY_SCALE };

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a < 0n && q * b !== a ? q - 1n : q;
}

export function pnlFor(side: Side, entry: bigint, mark: bigint, qty: bigint): bigint {
  return floorDiv(sideSign(side) * (mark - entry) * qty, QTY_SCALE);
}

export function marginFor(entry: bigint, qty: bigint, leverage: bigint): bigint {
  if (leverage < 1n) throw new Error('marginFor: leverage must be at least 1');
  const divisor = QTY_SCALE * leverage;
  return (entry * qty + divisor - 1n) / divisor;
}

/** The domain's liquidation price (qty in base units; the domain scales the margin). */
export function liquidationPriceFor(input: {
  side: Side;
  entry: bigint;
  qty: bigint;
  initialMargin: bigint;
  mmr: bigint;
}): bigint {
  return liquidationPrice(input);
}

/** A size in coins, exact, without trailing zeros: 5,000,000 units → "0.05". */
export function formatQty(qty: bigint): string {
  return formatUnits(qty, QTY_SCALE, 8).replace(/\.?0+$/, '');
}
