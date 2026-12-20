/**
 * Order card and position maths for the Trade screen.
 *
 * All money and prices are engine units (USD × 1e8, bigint); quantity is whole base units. The liquidation, margin
 * and fee rules come from @repo/domain, which the engine also uses, so the preview always matches what the engine
 * will do. Rules and worked examples: docs/testing-strategy.md and orderPreview.test.ts.
 */
import {
  PRICE_SCALE,
  fee as feeFor,
  initialMargin,
  liquidationPrice as liquidationPriceFor,
  maxLeverage as maxLeverageFor,
  unrealizedPnl,
  type Side,
} from '@repo/domain';

const MAX_DECIMALS = 8;
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;
const GROUPED_NUMBER = /^\d{1,3}(,\d{3})+(\.\d+)?$/;

/** Read a typed USD amount ("1,234.5") into engine units, or null if it is not a valid non-negative amount. */
export function parseUsd(text: string): bigint | null {
  const trimmed = text.trim();
  if (!PLAIN_NUMBER.test(trimmed) && !GROUPED_NUMBER.test(trimmed)) return null;

  const [whole, fraction = ''] = trimmed.replace(/,/g, '').split('.');
  if (fraction.length > MAX_DECIMALS) return null;

  return BigInt(whole) * PRICE_SCALE + BigInt(fraction.padEnd(MAX_DECIMALS, '0'));
}

/** How far the mark is from liquidation, as a percent of the mark. Zero once the position is liquidatable. */
export function distanceToLiquidationPct(side: Side, mark: bigint, liquidationPrice: bigint): number {
  if (mark <= 0n) return 0;
  const gap = side === 'LONG' ? mark - liquidationPrice : liquidationPrice - mark;
  if (gap <= 0n) return 0;
  // Percent with 5 decimals, computed in bigint so large prices keep their precision.
  return Number((gap * 10_000_000n) / mark) / 100_000;
}

export type MarketRules = {
  /** Maintenance margin rate, per-mille. */
  mmr: bigint;
  takerRate: bigint;
  makerRate: bigint;
  /** Divisor for the fee rates (the engine uses market.scale). */
  feeScale: bigint;
};

export type OrderInput = MarketRules & {
  side: Side;
  /** The margin the trader puts in. */
  amount: bigint;
  leverage: bigint;
  /** Entry price: the limit price, or the current price for a market order. */
  price: bigint;
  available: bigint;
  isLimit: boolean;
};

export type OrderProblem =
  | { kind: 'no-amount' }
  | { kind: 'no-price' }
  | { kind: 'leverage'; max: bigint }
  | { kind: 'below-minimum'; minAmount: bigint }
  | { kind: 'insufficient'; available: bigint };

export type OrderPreview = {
  qty: bigint;
  notional: bigint;
  margin: bigint;
  fee: bigint;
  liquidationPrice: bigint | null;
  distancePct: number | null;
  maxLeverage: bigint;
  /** Why the order cannot be placed yet, or null when it can. */
  problem: OrderProblem | null;
};

/**
 * Size an order from the amount put in, and preview its liquidation price and fee.
 * Quantity rounds down, so the margin never exceeds the amount (U1).
 */
export function previewOrder(input: OrderInput): OrderPreview {
  const maxLeverage = maxLeverageFor(input.mmr);
  const empty: OrderPreview = {
    qty: 0n,
    notional: 0n,
    margin: 0n,
    fee: 0n,
    liquidationPrice: null,
    distancePct: null,
    maxLeverage,
    problem: null,
  };

  if (input.amount <= 0n) return { ...empty, problem: { kind: 'no-amount' } };
  if (input.price <= 0n) return { ...empty, problem: { kind: 'no-price' } };
  if (input.leverage < 1n || input.leverage > maxLeverage) {
    return { ...empty, problem: { kind: 'leverage', max: maxLeverage } };
  }

  const qty = (input.amount * input.leverage) / input.price;
  if (qty === 0n) {
    const minAmount = (input.price + input.leverage - 1n) / input.leverage;
    return { ...empty, problem: { kind: 'below-minimum', minAmount } };
  }

  const notional = input.price * qty;
  const margin = initialMargin({ entry: input.price, qty, leverage: input.leverage });
  const liquidationPrice = liquidationPriceFor({
    side: input.side,
    entry: input.price,
    qty,
    initialMargin: margin,
    mmr: input.mmr,
  });
  const rate = input.isLimit ? input.makerRate : input.takerRate;

  return {
    qty,
    notional,
    margin,
    fee: feeFor(notional, rate, input.feeScale),
    liquidationPrice,
    distancePct: distanceToLiquidationPct(input.side, input.price, liquidationPrice),
    maxLeverage,
    problem: input.amount > input.available ? { kind: 'insufficient', available: input.available } : null,
  };
}

/** An open position as the API returns it (engine units, as strings). */
export type PositionPayload = {
  side: Side;
  qty: string;
  avgPrice: string;
  liquidationPrice: string;
};

export type PositionView = {
  side: Side;
  qty: bigint;
  entry: bigint;
  liquidationPrice: bigint;
  pnl: bigint;
  distancePct: number;
};

/** Live PnL and distance to liquidation for one position at the given mark price. */
export function viewPosition(position: PositionPayload, mark: bigint): PositionView {
  const qty = BigInt(position.qty);
  const entry = BigInt(position.avgPrice);
  const liquidationPrice = BigInt(position.liquidationPrice);

  return {
    side: position.side,
    qty,
    entry,
    liquidationPrice,
    pnl: unrealizedPnl({ side: position.side, entry, mark, qty }),
    distancePct: distanceToLiquidationPct(position.side, mark, liquidationPrice),
  };
}
