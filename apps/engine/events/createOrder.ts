import { PRICE_SCALE } from '@repo/domain';
import type { CreateOrderRequest } from '@repo/types';

type RawCreateOrder = { price?: string; qty: string; leverage: string } & Record<string, unknown>;

/**
 * Convert a CREATE_ORDER payload from the API into engine units.
 * The API sends whole-USD prices and integer quantities (see docs/testing-strategy.md §2):
 * price → USD × PRICE_SCALE, qty and leverage unscaled. A missing or "0" price means MARKET.
 */
export function parseCreateOrderPayload(raw: RawCreateOrder): CreateOrderRequest {
  // The backend validates the order shape (orderSchema) before it reaches the stream;
  // this step only converts units.
  return {
    ...raw,
    price: raw.price ? BigInt(raw.price) * PRICE_SCALE : 0n,
    qty: BigInt(raw.qty),
    leverage: BigInt(raw.leverage),
  } as CreateOrderRequest;
}
