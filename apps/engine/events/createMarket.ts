import {  MarketManager } from "@repo/engine-package";
import type { CreateMarketResponse } from "@repo/types";


const marketManager = MarketManager.create();



type CreateMarketPayload = {
  marketId: string;
  symbol: string;
  markPrice?: string;
  mmr?: string;
  takerRate?: string;
  makerRate?: string;
  taxationScale?: string;
};

export function createMarket(
  market: CreateMarketPayload
): CreateMarketResponse {
  return marketManager.addMarket({
    marketId: market.marketId,
    symbol: market.symbol,
    markPrice: BigInt(market.markPrice ?? "0"),
    mmr: BigInt(market.mmr ?? "5"),
    takerRate: BigInt(market.takerRate ?? "5"),
    makerRate: BigInt(market.makerRate ?? "2"),
    taxationScale: BigInt(market.taxationScale ?? "100"),
  });
}