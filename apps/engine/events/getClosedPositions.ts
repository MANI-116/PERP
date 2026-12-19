import { UserManager, MarketManager, Engine } from "@repo/engine-package";
import type { DeleteOrderResponse, } from "@repo/types";


const userManager = UserManager.create();


export function getClosedPositions(userId: string) {
  const response = userManager.getClosedPositions(userId);
  return response;
}
