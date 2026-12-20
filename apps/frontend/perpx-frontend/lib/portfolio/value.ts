/**
 * What the account is worth now, and where the value sits.
 *
 * Engine units: money and prices are USD × 1e8 (bigint), quantity is base units (1 coin = QTY_SCALE, units.ts).
 * Account value = available + held for open orders + Σ (margin + unrealised PnL) over open positions.
 * `locked` from GET /equity/available holds only margin reserved by open orders: the engine moves a position's
 * margin out of the user's collateral when it fills, so it is added back from the positions here.
 * Worked examples: value.test.ts.
 */
import type { Side } from '@repo/domain';

import { pnlFor } from './units';

export type HeldPosition = {
  id: string;
  marketId: string;
  side: Side;
  qty: bigint;
  entry: bigint;
  initialMargin: bigint;
  /** Current price, or null when the market has no price yet. */
  mark: bigint | null;
};

export type HeldAccount = { available: bigint; locked: bigint; positions: HeldPosition[] };

export type PositionValue = { margin: bigint; pnl: bigint; value: bigint; priced: boolean };

/** Margin plus unrealised PnL (P1, base-unit qty). Without a price the PnL is left at zero and `priced` says so. */
export function positionValue(position: HeldPosition): PositionValue {
  const pnl =
    position.mark === null
      ? 0n : pnlFor(position.side, position.entry, position.mark, position.qty);
  return { margin: position.initialMargin, pnl, value: position.initialMargin + pnl, priced: position.mark !== null };
}

export type AccountValue = {
  total: bigint;
  available: bigint;
  inOrders: bigint;
  inPositions: bigint;
  pnl: bigint;
  /** False when some position had no price, so its PnL is missing from the total. */
  allPriced: boolean;
};

export function accountValue(account: HeldAccount): AccountValue {
  let inPositions = 0n;
  let pnl = 0n;
  let allPriced = true;
  for (const position of account.positions) {
    const v = positionValue(position);
    inPositions += v.margin;
    pnl += v.pnl;
    allPriced &&= v.priced;
  }
  return {
    total: account.available + account.locked + inPositions + pnl,
    available: account.available,
    inOrders: account.locked,
    inPositions,
    pnl,
    allPriced,
  };
}

export type MarketShare = { marketId: string; value: bigint; pnl: bigint; shareBps: bigint };

const BPS = 10_000n;

/**
 * Value per market and its share of the whole account in basis points, rounded down. A market whose value is
 * zero or negative, or an account worth nothing, has a share of zero: a share is never negative.
 */
export function breakdownByMarket(account: HeldAccount): MarketShare[] {
  const total = accountValue(account).total;
  const byMarket = new Map<string, { value: bigint; pnl: bigint }>();
  for (const position of account.positions) {
    const v = positionValue(position);
    const row = byMarket.get(position.marketId) ?? { value: 0n, pnl: 0n };
    byMarket.set(position.marketId, { value: row.value + v.value, pnl: row.pnl + v.pnl });
  }

  return [...byMarket.entries()]
    .map(([marketId, { value, pnl }]) => ({
      marketId,
      value,
      pnl,
      shareBps: value > 0n && total > 0n ? (value * BPS) / total : 0n,
    }))
    .sort((a, b) => (a.value === b.value ? 0 : a.value > b.value ? -1 : 1));
}
