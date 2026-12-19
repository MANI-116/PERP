import {  MarketManager } from "@repo/engine-package";
import type {  GetOiResponse} from "@repo/types";



const marketManager = MarketManager.create();


export function getOpenInterest(marketId: string):GetOiResponse {
  const market = marketManager.getMarket(marketId);
  if (!market) {
    return { success: false, error: 'market not found' };
  }

  return {
    success: true,
    data: {
      marketId,
      openInterest: market.getOpenInterest().toString(),
      markPrice: market.markPrice.toString(),
    },
  };
}
