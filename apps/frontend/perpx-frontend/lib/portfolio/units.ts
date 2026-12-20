/**
 * Quantity in base units: 1 coin = QTY_SCALE units, so 0.05 BTC is 5,000,000. Prices and money are USD × 1e8.
 *   notional = price × qty / QTY_SCALE
 *   IM       = ceil(notional / leverage)                (M1, rounded up)
 *   PnL      = s·(mark − entry)·qty / QTY_SCALE         (P1, rounded towards −∞: against the trader, R)
 * The liquidation price formula is unchanged once margin is in the same scale as E·q. Worked examples: units.test.ts.
 *
 * TODO: import QTY_SCALE (and the qty-aware helpers, when they exist) from @repo/domain once the engine's
 * base-unit change lands. Same name and value.
 */
import { liquidationPrice, sideSign, type Side } from '@repo/domain';

import { formatUnits } from '@/lib/format';

export const QTY_SCALE = 100_000_000n;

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

/**
 * The domain's liquidation price with qty in base units. E·q is then USD × 1e8 × QTY_SCALE, so the margin is
 * scaled the same way before the domain function solves IM + s·(Lp − E)·q = m·Lp·q, keeping its rounding.
 */
export function liquidationPriceFor(input: {
  side: Side;
  entry: bigint;
  qty: bigint;
  initialMargin: bigint;
  mmr: bigint;
}): bigint {
  return liquidationPrice({ ...input, initialMargin: input.initialMargin * QTY_SCALE });
}

/** A size in coins, exact, without trailing zeros: 5,000,000 units → "0.05". */
export function formatQty(qty: bigint): string {
  return formatUnits(qty, QTY_SCALE, 8).replace(/\.?0+$/, '');
}
