import { parseQty, PRICE_SCALE } from '@repo/domain';
import type { CreateOrderRequest } from '@repo/types';

type RawCreateOrder = { price?: string; qty: string; leverage: string } & Record<string, unknown>;

/**
 * Convert a CREATE_ORDER payload from the API into engine units (see docs/testing-strategy.md §2):
 * - price: whole USD → USD × PRICE_SCALE. A missing or "0" price means MARKET.
 * - qty: decimal coin string ("0.05", at most 8 decimals) → base units (coins × QTY_SCALE), exactly.
 * - leverage: unscaled integer.
 * Throws when qty is not a valid coin quantity; the caller turns that into ORDER_REJECTED.
 */
export function parseCreateOrderPayload(raw: RawCreateOrder): CreateOrderRequest {
  // The backend validates the order shape (CreateOrderSchema) before it reaches the stream;
  // this step converts units, and parseQty re-checks qty because the stream also carries
  // liquidation orders and replays.
  return {
    ...raw,
    price: raw.price ? BigInt(raw.price) * PRICE_SCALE : 0n,
    qty: parseQty(String(raw.qty)),
    leverage: BigInt(raw.leverage),
  } as CreateOrderRequest;
}
