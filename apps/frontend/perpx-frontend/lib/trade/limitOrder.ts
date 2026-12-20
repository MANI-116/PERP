/**
 * Market and limit order rules, written to match what the engine does (docs/testing-strategy.md, O6–O8).
 *
 * - A long limit matches every ask at or below its price, a short every bid at or above it
 *   (packages/engine/structures/askstree.ts getBestAsks, bidstree.ts getBestBids). What is left rests on the book.
 * - A market order locks margin at the best opposite price ± 5% and never fills beyond it
 *   (packages/engine/structures/market.ts getSellEstimate / getBuyEstimate).
 * - The API takes whole-USD prices only (apps/backend/src/schemas.ts CreateOrderSchema).
 */
import { PRICE_SCALE, type Side } from '@repo/domain';

export type OrderType = 'MARKET' | 'LIMIT';

/** Best prices on the book, or null for an empty side. */
export type BookTop = { bestBid: bigint | null; bestAsk: bigint | null };

/** Default limit gap from the market: 1/1000 (0.1%), in whole dollars, at least one dollar. */
const DEFAULT_OFFSET_DIVISOR = 1000n;
const MARKET_PROTECTION_PCT = 5n;

export function isWholeDollar(price: bigint): boolean {
  return price % PRICE_SCALE === 0n;
}

function floorDollars(price: bigint): bigint {
  return price / PRICE_SCALE;
}

function ceilDollars(price: bigint): bigint {
  return (price + PRICE_SCALE - 1n) / PRICE_SCALE;
}

/**
 * A whole-dollar price just below the market for a long and just above it for a short, so the order waits.
 * Null when there is no market price, or no positive whole-dollar price below it.
 */
export function defaultLimitPrice(side: Side, reference: bigint | null): bigint | null {
  if (reference === null || reference <= 0n) return null;
  const byPct = floorDollars(reference) / DEFAULT_OFFSET_DIVISOR;
  const offset = byPct > 1n ? byPct : 1n;
  const dollars = side === 'LONG' ? floorDollars(reference) - offset : ceilDollars(reference) + offset;
  return dollars >= 1n ? dollars * PRICE_SCALE : null;
}

/**
 * Whether a limit order matches straight away (as a taker). Uses the book when it has loaded and the live price
 * until then. An empty opposite side means nothing can match, so the order waits.
 */
export function isMarketable(side: Side, limit: bigint, book: BookTop | null, livePrice: bigint | null): boolean {
  const opposite = book ? (side === 'LONG' ? book.bestAsk : book.bestBid) : livePrice;
  if (opposite === null) return false;
  return side === 'LONG' ? limit >= opposite : limit <= opposite;
}

/** The price the engine locks a market order's margin at, or null when the opposite side is empty. */
export function marketLockPrice(side: Side, book: BookTop | null, livePrice: bigint | null): bigint | null {
  const reference = book ? (side === 'LONG' ? book.bestAsk : book.bestBid) : livePrice;
  if (reference === null) return null;
  const slippage = (reference * MARKET_PROTECTION_PCT) / 100n;
  return side === 'LONG' ? reference + slippage : reference - slippage;
}
