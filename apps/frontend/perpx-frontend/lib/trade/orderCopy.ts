/**
 * The words on the order card. Every number comes from real values; nothing is copied from the design's examples.
 * The help line for a limit order says what the engine really does with it (docs/testing-strategy.md, O6).
 */
import { PRICE_SCALE, type Side } from '@repo/domain';

import { formatUnits } from '@/lib/format';
import type { OrderType } from './limitOrder';
import type { OrderProblem } from './orderPreview';
import { formatQuantity, orderValue, type QuantityUnit } from './quantity';

export type MarketNames = { name: string; ticker: string };

const dollars = (price: bigint) => formatUnits(price, PRICE_SCALE, 0);
const usdc = (value: bigint) => formatUnits(value, PRICE_SCALE, 2);
const sideWord = (side: Side) => (side === 'LONG' ? 'Long' : 'Short');

/** "Long 1 BTC", or "Long 1 BTC at 98,000" for a limit order. */
export function buttonLabel({
  side,
  type,
  qty,
  limitPrice,
  market,
}: {
  side: Side;
  type: OrderType;
  qty: bigint;
  limitPrice: bigint | null;
  market: MarketNames;
}): string {
  const base = `${sideWord(side)} ${formatQuantity(qty)} ${market.ticker}`;
  return type === 'LIMIT' && limitPrice !== null ? `${base} at ${dollars(limitPrice)}` : base;
}

/** One line under the order type that says when the order opens. */
export function helpLine({
  side,
  type,
  market,
  livePrice,
  limitPrice,
  marketable,
}: {
  side: Side;
  type: OrderType;
  market: MarketNames;
  livePrice: bigint | null;
  limitPrice: bigint | null;
  marketable: boolean;
}): string {
  const long = side === 'LONG';
  if (type === 'MARKET') {
    return livePrice === null ? 'Opens now, at the best price.' : `Opens now, at about ${dollars(livePrice)}.`;
  }
  if (limitPrice === null) return `Opens when ${market.name} reaches your price.`;
  const price = dollars(limitPrice);
  if (!marketable) return `Waits until ${market.name} ${long ? 'falls' : 'rises'} to ${price}. Cancel any time.`;
  return (
    `${long ? 'Sellers' : 'Buyers'} are already at ${price} or ${long ? 'lower' : 'higher'}, ` +
    `so it fills now as a taker, at ${price} or better. Any part left over waits at your price.`
  );
}

/** The other unit, under the quantity field. */
export function worthLine({
  unit,
  qty,
  price,
  market,
}: {
  unit: QuantityUnit;
  qty: bigint | null;
  price: bigint | null;
  market: MarketNames;
}): string {
  if (qty === null) return `Choose how much ${market.name} to trade.`;
  if (price === null) return 'Waiting for a price.';
  return unit === 'COIN'
    ? `Worth ${usdc(orderValue(qty, price))} USDC`
    : `About ${formatQuantity(qty)} ${market.ticker}`;
}

/** Why the button cannot be pressed, in the words the design uses. Null when it can. */
export function blockedReason(problem: OrderProblem | null, side: Side, market: MarketNames): string | null {
  if (!problem) return null;
  switch (problem.kind) {
    case 'no-quantity':
      return 'Enter a quantity';
    case 'no-limit-price':
      return 'Enter a limit price';
    case 'limit-not-whole':
      return 'Use a whole-dollar limit price';
    case 'no-price':
      return 'Waiting for a price';
    case 'leverage':
      return `Leverage goes up to ${problem.max}x here`;
    case 'below-minimum':
      return `Trade at least ${formatQuantity(problem.min)} ${market.ticker}`;
    case 'no-liquidity':
      return side === 'LONG' ? 'No sellers right now' : 'No buyers right now';
    case 'insufficient':
      return 'Not enough USDC';
  }
}
