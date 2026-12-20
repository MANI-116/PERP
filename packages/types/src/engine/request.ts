import type { OrderSide, OrderType } from "../domain/order";

export interface CreateUserRequest{
    userId:string,
}
export interface GetDepthRequest{
    marketId:string
}

export interface GetOiRequest{
    marketId:string
}

export interface CreateMarketRequest{
    marketId:string;
}
export interface DeleteOrderRequest{
    marketId:string,
    orderId:string,
    /** The requester, from the session. The engine refuses unless it owns the order. */
    userId:string
}


export interface RampUserRequest{
    userId:string,
    credit:BigInt
}

export interface GetPositionsRequest{
    userId:string,
    marketId:string
}

export interface GetEquityRequest{
    userId:string
}

export interface CreateOrderRequest{
    type:OrderType,
    marketId:string
    userId:string,
    side:OrderSide,
    leverage:bigint,
    /** base units: coins × QTY_SCALE (1e8) */
    qty:bigint,
    price:bigint,
    orderId:string,
    liquidationId?:string
}

/** Health round trip: the engine answers PING from its loop and changes nothing. */
export interface PingRequest{}

/**
 * CREATE_ORDER as the backend puts it on the stream: qty is still the decimal coin string from
 * the API ("0.05"); the engine converts it to base units with parseQty (apps/engine/events/createOrder.ts).
 */
export type CreateOrderStreamRequest = Omit<CreateOrderRequest, 'qty'> & { qty: string };

export interface RestoreSnapshotRequest{
    snapshot:string,
    lastEventId:string,
    liquidationCounters:Record<string,string>
}

export interface CreateOrderCommand{
    type:OrderType,
    marketId:string
    userId:string,
    side:OrderSide,
    leverage:string,
    /** decimal coin string, at most 8 decimals ("0.05"); the engine converts it with parseQty */
    qty:string,
    price:string,
    orderId:string
}




// export interface EngineRequest{
//     type:"CREATE_ORDER"|"CREATE_USER"|"RAMP_USER"|"CREATE_MARKET"|"UPDATE_MARKET"|"DELETE_ORDER",
//     payload:CreateUser|EngineCreateOrder|CreateMarket|DeleteOrder
//     corelationId:string
// }

// export interface CreateMarketRequest{
//     name: string;
//     symbol: string;
//     slug: string;
//     scale: string;
//     markPrice: string;
//     takerRate: string;
//     makerRate: string;
//     mmr: string;

// }
