import { UserManager, MarketManager } from "@repo/engine-package";
import type { DeleteOrderResponse } from "@repo/types";

export type DeleteOrderRequest = { orderId: string; marketId: string; userId: string };

/**
 * Cancel a resting order on behalf of `userId`.
 *
 * An order is tracked in three places: the order book, the user's locked margin,
 * and (for a close order) the position's reserved close quantity. All three are
 * released together.
 *
 * O1: only the owner may cancel. O5: every failure is an error result, never a
 * throw. A throw would leave the event un-ACKed and fail it again on every replay.
 */
export function deleteOrder({ orderId, marketId, userId }: DeleteOrderRequest): DeleteOrderResponse {
  // Resolve singletons per call: module-level instances go stale after a reset.
  const market = MarketManager.create().getMarket(marketId);
  const userManager = UserManager.create();
  const fail = (error: string): DeleteOrderResponse => ({ success: false, error, orderId, marketId });

  if (!market) return fail("orderbook not found");

  const owner = market.orderbook.getOrderUserId(orderId);
  if (!owner.success) return fail("order not found");
  if (owner.data !== userId) return fail("not the owner of this order");

  const reserved = market.orderbook.getReservedQty(orderId);
  if (reserved.success && (reserved.data as bigint) > 0n) {
    const position = userManager.getPosition(userId, marketId);
    if (!position.success) return fail("order reserves close quantity but its position was not found");
    market.releaseReservedCloseQty(position.positionId, orderId);
  }

  const response = market.orderbook.deleteOrder(orderId) as {
    success: boolean;
    updates?: DeleteOrderResponse["updates"];
    order?: { userId: string };
  };
  if (response.success && response.order) {
    userManager.releaseLockAmount(response.order.userId, orderId);
  }

  return { success: response.success, updates: response.updates, orderId, marketId };
}
