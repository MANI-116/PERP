/**
 * Order card and position maths for the Trade screen.
 *
 * All money and prices are engine units (USD × 1e8, bigint); quantity is whole base units. The liquidation, margin
 * and fee rules come from @repo/domain, which the engine also uses, so the preview always matches what the engine
 * will do. Rules and worked examples: docs/testing-strategy.md and orderPreview.test.ts.
 */
import {
  fee as feeFor,
  initialMargin,
  liquidationPrice as liquidationPriceFor,
  maxLeverage as maxLeverageFor,
  unrealizedPnl,
  type Side,
} from '@repo/domain';

import { isMarketable, isWholeDollar, marketLockPrice, type BookTop, type OrderType } from './limitOrder';
import { orderValue, quantityRules } from './quantity';

export { parseUsd } from './parse';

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
  type: OrderType;
  /** Quantity in base units, already rounded down to the step; null when nothing is typed. */
  qty: bigint | null;
  leverage: bigint;
  /** Last traded price, or null while it loads. */
  livePrice: bigint | null;
  /** The typed limit price, or null when the field is empty. Ignored for a market order. */
  limitPrice: bigint | null;
  /** Best bid and ask, or null until the book has loaded. */
  book: BookTop | null;
  available: bigint;
};

export type OrderProblem =
  | { kind: 'no-quantity' }
  | { kind: 'no-limit-price' }
  | { kind: 'limit-not-whole' }
  | { kind: 'no-price' }
  | { kind: 'leverage'; max: bigint }
  | { kind: 'below-minimum'; min: bigint }
  | { kind: 'no-liquidity' }
  | { kind: 'insufficient'; available: bigint; needed: bigint };

export type OrderPreview = {
  qty: bigint;
  /** Price the order is valued at: the limit price, or the live price for a market order. */
  price: bigint;
  notional: bigint;
  /** What you pay: order value / leverage, rounded up (M1). */
  margin: bigint;
  fee: bigint;
  feeKind: 'maker' | 'taker';
  /** A limit order that matches straight away (O6). Always false for a market order. */
  marketable: boolean;
  liquidationPrice: bigint | null;
  distancePct: number | null;
  maxLeverage: bigint;
  /** Why the order cannot be placed yet, or null when it can. */
  problem: OrderProblem | null;
};

/** The engine's lock before matching: floor(value / leverage) + floor(value × taker / scale) (engine.ts lockMargin). */
function engineLock(value: bigint, leverage: bigint, rules: MarketRules): bigint {
  return value / leverage + (value * rules.takerRate) / rules.feeScale;
}

/** Problems that stop any preview, in the order the trader should fix them. */
function inputProblem(input: OrderInput, maxLeverage: bigint): OrderProblem | null {
  if (input.qty === null) return { kind: 'no-quantity' };
  if (input.type === 'LIMIT') {
    if (input.limitPrice === null || input.limitPrice <= 0n) return { kind: 'no-limit-price' };
    if (!isWholeDollar(input.limitPrice)) return { kind: 'limit-not-whole' };
  } else if (input.livePrice === null || input.livePrice <= 0n) {
    return { kind: 'no-price' };
  }
  if (input.leverage < 1n || input.leverage > maxLeverage) return { kind: 'leverage', max: maxLeverage };
  const { min } = quantityRules();
  if (input.qty < min) return { kind: 'below-minimum', min };
  return null;
}

/** Whether the engine would refuse the order for lack of a counterparty or of funds (O7). */
function fundingProblem(input: OrderInput, qty: bigint, price: bigint): OrderProblem | null {
  const lockPrice = input.type === 'LIMIT' ? price : marketLockPrice(input.side, input.book, input.livePrice);
  if (lockPrice === null) return { kind: 'no-liquidity' };
  const needed = engineLock(orderValue(qty, lockPrice), input.leverage, input);
  // The engine locks only when available is strictly more than the amount (user.ts lockAmount).
  return input.available > needed ? null : { kind: 'insufficient', available: input.available, needed };
}

/**
 * Value an order of a given quantity, and preview what you pay, its fee and its liquidation price.
 * A limit order is valued at its limit price, a market order at the live price. Moving leverage changes what you
 * pay, never the quantity.
 */
export function previewOrder(input: OrderInput): OrderPreview {
  const maxLeverage = maxLeverageFor(input.mmr);
  const empty: OrderPreview = {
    qty: 0n,
    price: 0n,
    notional: 0n,
    margin: 0n,
    fee: 0n,
    feeKind: 'taker',
    marketable: false,
    liquidationPrice: null,
    distancePct: null,
    maxLeverage,
    problem: null,
  };

  const problem = inputProblem(input, maxLeverage);
  if (problem) return { ...empty, problem };

  const qty = input.qty!;
  const isLimit = input.type === 'LIMIT';
  const price = isLimit ? input.limitPrice! : input.livePrice!;
  const marketable = isLimit && isMarketable(input.side, price, input.book, input.livePrice);
  const feeKind = isLimit && !marketable ? 'maker' : 'taker';
  const notional = orderValue(qty, price);
  const margin = initialMargin({ entry: price, qty, leverage: input.leverage });
  const liquidationPrice = liquidationPriceFor({
    side: input.side,
    entry: price,
    qty,
    initialMargin: margin,
    mmr: input.mmr,
  });

  return {
    qty,
    price,
    notional,
    margin,
    fee: feeFor(notional, feeKind === 'maker' ? input.makerRate : input.takerRate, input.feeScale),
    feeKind,
    marketable,
    liquidationPrice,
    distancePct: distanceToLiquidationPct(input.side, price, liquidationPrice),
    maxLeverage,
    problem: fundingProblem(input, qty, price),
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
