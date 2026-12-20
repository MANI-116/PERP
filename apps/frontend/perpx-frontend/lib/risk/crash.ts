/**
 * Crash simulator: what happens to each position, and to the account, if prices move by a given percentage.
 *
 * Engine units throughout: prices and money are USD × 1e8 (bigint), quantity is base units (1 coin = QTY_SCALE,
 * lib/portfolio/units.ts). A move is in
 * basis points (−1,500 = −15%). The rules match the engine:
 * - PnL is `s·(P − E)·q / QTY_SCALE`, rounded against the trader (P1, R; `pnlFor`).
 * - A long is liquidated when `P ≤ Lp`, a short when `P ≥ Lp` (L6; the engine's trees use the same inclusive test).
 * - Closing pays back `margin + PnL` when that is positive. When it is negative the trader gets nothing and the
 *   rest is a shortfall the exchange must cover (the engine's `handleBankRuptcy`). There is no insurance fund yet.
 * Fees on the closing trade are left out, and the close is assumed to fill at the moved price.
 * Worked examples: crash.test.ts.
 */
import type { Side } from '@repo/domain';

import { pnlFor } from '@/lib/portfolio/units';

export const MOVE_SCALE = 10_000n;

export type CrashPosition = {
  id: string;
  marketId: string;
  side: Side;
  qty: bigint;
  entry: bigint;
  initialMargin: bigint;
  /** The engine's liquidation price for this position. */
  liquidationPrice: bigint;
  /** Price before the move. */
  mark: bigint;
};

export type PositionOutcome = {
  id: string;
  marketId: string;
  side: Side;
  price: bigint;
  pnl: bigint;
  /** Margin plus PnL at the moved price; negative past bankruptcy. */
  equity: bigint;
  liquidated: boolean;
  /** What the trader has from this position after the move: equity while open, max(0, equity) once closed. */
  returned: bigint;
  /** Loss beyond the margin that someone else would have to cover. */
  shortfall: bigint;
};

/**
 * The mark moved by `moveBps`. Integer division rounds against the trader (R): down for a long, up for a short, so
 * the simulator never shows a position as safe on a rounding fraction the engine would not give it.
 */
export function movedPrice(side: Side, mark: bigint, moveBps: bigint): bigint {
  if (moveBps < -MOVE_SCALE) throw new Error('movedPrice: a price cannot fall more than 100%');
  const scaled = mark * (MOVE_SCALE + moveBps);
  if (side === 'LONG') return scaled / MOVE_SCALE;
  return (scaled + MOVE_SCALE - 1n) / MOVE_SCALE;
}

function isLiquidated(side: Side, price: bigint, liquidationPrice: bigint): boolean {
  return side === 'LONG' ? price <= liquidationPrice : price >= liquidationPrice;
}

export function simulatePosition(position: CrashPosition, moveBps: bigint): PositionOutcome {
  const price = movedPrice(position.side, position.mark, moveBps);
  const pnl = pnlFor(position.side, position.entry, price, position.qty);
  const equity = position.initialMargin + pnl;
  const liquidated = isLiquidated(position.side, price, position.liquidationPrice);

  return {
    id: position.id,
    marketId: position.marketId,
    side: position.side,
    price,
    pnl,
    equity,
    liquidated,
    returned: liquidated && equity < 0n ? 0n : equity,
    shortfall: liquidated && equity < 0n ? -equity : 0n,
  };
}

export type CrashAccount = {
  available: bigint;
  /** Collateral held for open orders. */
  locked: bigint;
  positions: CrashPosition[];
};

/** The same move for every market, unless a market has its own. */
export type CrashMoves = { all: bigint; byMarket?: Record<string, bigint> };

export type CrashResult = {
  outcomes: PositionOutcome[];
  valueBefore: bigint;
  valueAfter: bigint;
  change: bigint;
  /** Ids of the positions that would be liquidated. */
  liquidated: string[];
  shortfall: bigint;
};

export function simulateCrash(account: CrashAccount, moves: CrashMoves): CrashResult {
  const cash = account.available + account.locked;
  const outcomes = account.positions.map((position) =>
    simulatePosition(position, moves.byMarket?.[position.marketId] ?? moves.all),
  );
  const valueBefore = account.positions.reduce((sum, position) => sum + simulatePosition(position, 0n).equity, cash);
  const valueAfter = outcomes.reduce((sum, outcome) => sum + outcome.returned, cash);

  return {
    outcomes,
    valueBefore,
    valueAfter,
    change: valueAfter - valueBefore,
    liquidated: outcomes.filter((o) => o.liquidated).map((o) => o.id),
    shortfall: outcomes.reduce((sum, o) => sum + o.shortfall, 0n),
  };
}
