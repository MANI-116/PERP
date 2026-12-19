import {  MarketManager } from "@repo/engine-package";
import type {  GetDepthResponse } from "@repo/types";


const marketManager = MarketManager.create();



export function getDepth(marketId: string):GetDepthResponse {
  const market = marketManager.getMarket(marketId);
  if (!market) {
    return { success: false, error: 'no market found' };
  }

  const bids = [...market.orderbook.bids.entries()]
    .sort((a, b) => {
      if (a[0] < b[0]) {
        return -1;
      } else if (a[0] > b[0]) {
        return 1;
      }
      return 0;
    })
    .map((e) => {
      return [e[0].toString(), e[1].totalQty.toString()];
    });

  const asks = [...market.orderbook.asks.entries()]
    .sort((a, b) => {
      if (a[0] < b[0]) {
        return -1;
      } else if (a[0] > b[0]) {
        return 1;
      }
      return 0;
    })
    .map((e) => {
      return [e[0].toString(), e[1].totalQty.toString()];
    });

  return {
    success: true,
    data: { uidAtSnapshot: market.orderbook.getUpdateId() - 1, asks, bids },
  };
}