/**
 * Past orders for the Portfolio, from GET /orders/:marketId (prices in engine units, USD × 1e8, as strings).
 *
 * There is no closed-position history (product decision), so orders that are over stand in for past trades.
 * The dbPoller writes three states: OPEN (resting), FILLED (partly filled, still resting) and CLOSED (over: fully
 * filled, cancelled or rejected). Cancelled and rejected look the same in the record, so an unfilled closed order
 * is "not filled" rather than guessed to be cancelled. Worked examples: pastOrders.test.ts.
 */
import type { Side } from '@repo/domain';

export type OrderRecord = {
  orderId: string;
  marketId: string;
  side: Side;
  type: 'LIMIT' | 'MARKET';
  qty: string;
  filled: string;
  price: string;
  state: string;
  createdAt: string;
};

export type PastOrderStatus = 'filled' | 'partly-filled' | 'not-filled';

export type PastOrder = {
  id: string;
  marketId: string;
  side: Side;
  type: 'LIMIT' | 'MARKET';
  qty: bigint;
  filled: bigint;
  /** The order's price, or null for a market order sent without one. */
  price: bigint | null;
  status: PastOrderStatus;
  createdAt: Date;
};

const INTEGER = /^\d+$/;

/** One record as a past order, or null when its numbers or date cannot be read. */
export function toPastOrder(record: OrderRecord): PastOrder | null {
  if (!INTEGER.test(record.qty) || !INTEGER.test(record.filled) || !INTEGER.test(record.price)) return null;
  const createdAt = new Date(record.createdAt);
  if (Number.isNaN(createdAt.getTime())) return null;

  const qty = BigInt(record.qty);
  const filled = BigInt(record.filled);
  const price = BigInt(record.price);
  const status: PastOrderStatus = filled === 0n ? 'not-filled' : filled >= qty ? 'filled' : 'partly-filled';

  return {
    id: record.orderId,
    marketId: record.marketId,
    side: record.side,
    type: record.type,
    qty,
    filled,
    price: price === 0n ? null : price,
    status,
    createdAt,
  };
}

/** Orders that are over (state CLOSED), newest first. Unreadable records are left out. */
export function pastOrders(records: OrderRecord[]): PastOrder[] {
  return records
    .filter((record) => record.state === 'CLOSED')
    .map(toPastOrder)
    .filter((order): order is PastOrder => order !== null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export const STATUS_LABEL: Record<PastOrderStatus, string> = {
  filled: 'Filled',
  'partly-filled': 'Partly filled',
  'not-filled': 'Not filled',
};
