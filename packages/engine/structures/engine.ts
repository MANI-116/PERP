import { z } from 'zod';
import {
  initialMargin as marginFor,
  isSolventAtOpen,
  maxLeverage,
  minQty,
  MIN_LEVERAGE,
  notional,
  QTY_SCALE,
  realizedPnl,
} from '@repo/domain';
import crypto from 'crypto';
import { UserManager } from './userManager';
import { MarketManager } from './marketManager';
import type { CreateOrderRequest, EngineResponse, MatchOrder } from '@repo/types';
import type { Market } from './market';
import { Order } from './order';
import { rejectOrderResponse, acceptOrderResponse } from '../lib/placeOrderResponses';
import { migrateCoreDataV1toV2 } from './snapshotMigration';

/**
 * v2: quantities are base units (coins × QTY_SCALE) and positions carry a cost basis.
 * v1 snapshots (whole coins) are converted on load by migrateCoreDataV1toV2.
 */
const SNAPSHOT_VERSION = 2;

const engineSnapshotschema = z.object({
  schemaVersion: z.number(),
  checksum: z.string(),
  coreData: z.string(),
});

export class Engine {
  private userManager: UserManager;
  private marketManager: MarketManager;
  private static engine: Engine | null;
  private exchangeMarketBalance = 100000000n;
  private feesCollected = 0n;

  private currentEventId = 0n;
  liquidationCounters = new Map<string, bigint>();

  static readonly SNAPSHOT_VERSION = SNAPSHOT_VERSION;

  static reset() {
    Engine.engine = null;
  }

  constructor() {
    this.userManager = UserManager.create();
    this.marketManager = MarketManager.create();
  }

  static create() {
    if (Engine.engine) {
      return Engine.engine;
    }
    Engine.engine = new Engine();
    return Engine.engine;
  }

  getNextEventId(): bigint {
    this.currentEventId += 1n;
    return this.currentEventId;
  }

  getLastEventId(): bigint {
    return this.currentEventId;
  }

  setEventId(id: bigint) {
    this.currentEventId = id;
  }

  setLiquidationCounters(counters: Record<string, string>) {
    for (const [marketId, counter] of Object.entries(counters)) {
      this.liquidationCounters.set(marketId, BigInt(counter));
    }
  }

  getLiquidationCountersForSnapshot(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [marketId, counter] of this.liquidationCounters) {
      result[marketId] = counter.toString();
    }
    return result;
  }

  private static computeChecksum(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  getSnapshot() {
    const userManagerSnapshot = this.userManager.giveSnapshot();
    const marketManagerSnapshot = this.marketManager.giveSnapshot();
    const coreData = JSON.stringify({
      userManagerSnapshot,
      marketManagerSnapshot,
      lastEventId: this.currentEventId.toString(),
      liquidationCounters: this.getLiquidationCountersForSnapshot(),
      exchangeMarketBalance: this.exchangeMarketBalance.toString(),
    });
    return JSON.stringify({
      schemaVersion: SNAPSHOT_VERSION,
      checksum: Engine.computeChecksum(coreData),
      coreData,
    });
  }

  static createFromSnapshot(snapshotString: string) {
    const parseData = engineSnapshotschema.safeParse(JSON.parse(snapshotString));
    if (!parseData.success) {
      console.log('snapshot validation failed:', parseData.error);
      return null;
    }
    const snapshot = parseData.data;

    // Version check
    if (snapshot.schemaVersion > SNAPSHOT_VERSION) {
      console.log('snapshot version', snapshot.schemaVersion, '> engine version', SNAPSHOT_VERSION);
      return null;
    }

    // Checksum validation
    const expectedChecksum = Engine.computeChecksum(snapshot.coreData);
    if (snapshot.checksum !== expectedChecksum) {
      console.log('snapshot checksum mismatch: expected', expectedChecksum, 'got', snapshot.checksum);
      return null;
    }

    // Parse coreData to get the actual fields
    let parsed: {
      userManagerSnapshot: string;
      marketManagerSnapshot: string;
      lastEventId: string;
      liquidationCounters: Record<string, string>;
      exchangeMarketBalance: string;
    };
    try {
      // The checksum covers the coreData as written; convert older schemas only after it is verified.
      const coreData = snapshot.schemaVersion < 2 ? migrateCoreDataV1toV2(snapshot.coreData) : snapshot.coreData;
      parsed = JSON.parse(coreData);
    } catch {
      console.log('snapshot: failed to parse coreData');
      return null;
    }

    const engine = Engine.create();
    const marketManager = MarketManager.createFromSnapshot(parsed.marketManagerSnapshot);
    if (!marketManager) return null;
    const userManager = UserManager.createFromSnapshot(parsed.userManagerSnapshot);
    if (!userManager) return null;
    engine.userManager = userManager;
    engine.marketManager = marketManager;
    engine.currentEventId = BigInt(parsed.lastEventId);
    engine.setLiquidationCounters(parsed.liquidationCounters);
    engine.exchangeMarketBalance = BigInt(parsed.exchangeMarketBalance);
    return engine;
  }

  handleBankRuptcy(position: string, amount: bigint) {
    console.log('exchange balance:', this.exchangeMarketBalance);
    console.log('handling bankruptsy-', amount);
    this.exchangeMarketBalance += amount;
    if (this.exchangeMarketBalance < 0) {
      console.log('handling ADL', this.exchangeMarketBalance);
      //TODO ---> perform ADL
    }
  }

  /** The exchange's own balance (fees in, bankruptcy shortfalls out), USD × 1e8. */
  getExchangeBalance(): bigint {
    return this.exchangeMarketBalance;
  }

  /** Fees actually collected since start (or since the snapshot was taken), USD × 1e8. */
  getFeesCollected(): bigint {
    return this.feesCollected;
  }

  /** Move a fee from a position's margin to the exchange. Collects nothing if the margin cannot pay it. */
  private chargeFee(market: Market, positionId: string, tax: bigint): bigint {
    if (tax <= 0n) return 0n;
    const res = market.cutInitialMargin(positionId, tax);
    if (!res.success) {
      console.log('fee not collected, margin too small:', res.error);
      return 0n;
    }
    this.exchangeMarketBalance += tax;
    this.feesCollected += tax;
    return tax;
  }

  /** Pay a closing settlement to the user; a negative one is a shortfall the exchange absorbs. */
  private settle(userId: string, positionId: string, amount: bigint) {
    if (amount > 0n) this.userManager.rampUser(userId, amount);
    else if (amount < 0n) this.handleBankRuptcy(positionId, amount);
  }

  /**
   * Debit an opening fill's margin from the order's lock. An order that reserved close quantity
   * locked nothing for opening; if its fill still opens (the position shrank under it), fund the
   * margin from the user's available balance instead of failing the match.
   */
  private debitOpeningMargin(userId: string, orderId: string, margin: bigint) {
    if (margin <= 0n) return;
    if (this.userManager.debitLockAmount(userId, orderId, margin).success) return;
    const top = this.userManager.lockAmount(userId, margin, `${orderId}:open`);
    if (top.success && this.userManager.debitLockAmount(userId, `${orderId}:open`, margin).success) {
      this.userManager.releaseLockAmount(userId, `${orderId}:open`);
      return;
    }
    throw new Error('locked balance logic got skewed');
  }

  /** Open a new position of `qty` base units whose fills cost `basis` in total. Returns the margin debited. */
  private openPosition(order: MatchOrder, market: Market, qty: bigint, basis: bigint, fillType: 'maker' | 'taker') {
    const margin = marginFor({ entry: order.price, qty, leverage: order.leverage });
    this.debitOpeningMargin(order.userId, order.orderId, margin);
    const { positionId } = market.createPosition(order.userId, qty, order.price, order.side, margin, basis);
    this.userManager.addPosition(order.userId, market.marketId, positionId);
    order.tax += this.chargeFee(market, positionId, market.calculatetax(basis, fillType));
    return margin;
  }

  /**
   * Settle one fill of `order.qtyTransfered` base units at `order.price` for one side.
   *
   * Money moves (C1, exact):
   *  - the fill's notional N = ceil(price × qty / QTY_SCALE) is the same number for both sides;
   *  - opening: margin ceil(N_open / leverage) moves from the order's lock into the position, and the
   *    fee on N_open moves from the position's margin to the exchange;
   *  - closing q′: the position releases floor(IM·q′/q) of margin and its cost basis B′ (closeBasis);
   *    the user receives margin + s·(N_close − B′) − fee; a negative result is a shortfall the exchange absorbs;
   *  - a flip closes the whole position with N_close = N(price, held) and opens the rest with N − N_close.
   */
  matchOrderExecution(order: MatchOrder, market: Market, fillType: 'maker' | 'taker'): bigint {
    let debitedAmount = 0n;
    const response = this.userManager.getPosition(order.userId, market.marketId);
    if (!response.success && response.error === 'user not found') {
      throw new Error('user not found');
    }
    const qty = order.qtyTransfered;
    const fillNotional = notional(order.price, qty);
    order.tax = 0n;

    if (!response.success) {
      debitedAmount = this.openPosition(order, market, qty, fillNotional, fillType);
    } else {
      const positionId = response.positionId;
      const getData = market.getData(positionId, { keys: ['side', 'qty'] });
      if (!getData.success || !getData.data) throw new Error('market position data fetch failed');
      const { side: heldSide, qty: heldQty } = getData.data;

      if (order.side === heldSide) {
        const margin = marginFor({ entry: order.price, qty, leverage: order.leverage });
        this.debitOpeningMargin(order.userId, order.orderId, margin);
        market.increasePosition(positionId, qty, fillNotional, margin);
        order.tax += this.chargeFee(market, positionId, market.calculatetax(fillNotional, fillType));
        debitedAmount = margin;
      } else {
        const closeQty = qty < heldQty ? qty : heldQty;
        const closeNotional = closeQty === qty ? fillNotional : notional(order.price, closeQty);
        const { releasedMargin, releasedBasis, closed } = market.reducePosition(positionId, order.orderId, closeQty);
        const pnl = realizedPnl({ side: heldSide, basis: releasedBasis, exitNotional: closeNotional });
        const closeTax = market.calculatetax(closeNotional, fillType);
        this.exchangeMarketBalance += closeTax;
        this.feesCollected += closeTax;
        order.tax += closeTax;
        this.settle(order.userId, positionId, releasedMargin + pnl - closeTax);
        if (closed) this.userManager.removePosition(order.userId, market.marketId);

        if (qty > closeQty) {
          debitedAmount = this.openPosition(order, market, qty - closeQty, fillNotional - closeNotional, fillType);
        }
      }
    }

    //release the leftover locked amount of the orders that are filled
    if (order.state === 'FILLED' && fillType === 'maker') {
      this.userManager.releaseLockAmount(order.userId, order.orderId);
    }

    return debitedAmount;
  }

  lockMargin(
    payload: Order,
    market: Market
  ):
    | { success: false; error: string }
    | {
        success: true;
        message: string;
        openingQty: bigint;
        lockedAmount: bigint;
        /** Worst price a MARKET order may fill at: the price its margin was locked for. */
        protectionPrice?: bigint;
      } {


    const leverageError = validateLeverage(payload.leverage, market.mmr);
    if (leverageError) {
      return { success: false, error: leverageError };
    }
    let protectionPrice: bigint | undefined;

    const sameMarketPosition = this.userManager.getPosition(payload.userId, market.marketId);

    if(!sameMarketPosition.success && sameMarketPosition.error === "user not found") return { success:false,error:"user not found"}

    //existing position found for the user
    if (sameMarketPosition.success) {
      const getdataRes = market.getData(sameMarketPosition.positionId, {
        keys: ['side', 'qty', 'state','reservedQuantity'],
      });

      if (!getdataRes.success) {
        return {
          success: false,
          error: '[CRITICAL] POSTION FOUND BUT NOT ABLE TO GET ITS DATE FROM THE MARKET',
        };
      }

      const { side, qty: positionQty, state,reservedQuantity } = getdataRes.data!;

      if (state === 'LIQUIDATING') {
        return {
          success: false,
          error: 'position in liquidating state cannot lock balances',
        };
      }

      //same side position -- expanding order
      if (payload.side === side) {
        console.log('locking margin for expanding order');
        if (payload.type === 'MARKET') {
          const estimateResult = side === 'SHORT' ? market.getBuyEstimate(5n, 100n) : market.getSellEstimate(5n, 100n);
          if (!estimateResult.success) return { success: false, error: estimateResult.error! };
          const estimatedPrice = estimateResult.estimate!;
          protectionPrice = estimatedPrice;
        }
        const initialMargin = openingLock(market, payload.qty, protectionPrice ?? payload.price, payload.leverage);
        const lockResponse = this.userManager.lockAmount(payload.userId, initialMargin,payload.orderId);

        if (!lockResponse.success) {
          return { success: false, error: lockResponse.error! };
        }
        return {
          success: true,
          message: lockResponse.message!,
          openingQty: payload.qty,
          lockedAmount: initialMargin,
          protectionPrice,
        };
      } else {
        //opposite order
        const unreservedQty = positionQty - reservedQuantity;


        //unreserved is 0 reject oreder

        if(unreservedQty <= 0) return { success:false,error:" all position qty is reserved to close,plz close those orders to place "}


        const openingQty = payload.qty - unreservedQty;
        //unreserved > 0 and opening qty > 0  --> reduce the the order

        if(openingQty > 0){
          //reducing qty
          payload.qty = unreservedQty;
          
        }
        


        //unreserved > 0 and opening qty < 0 reserve the qty

        // let initialMargin = 0n;
        // if (openingQty > 0n) {
        //   // this order have extra qty than avaialble qty for close ==> need to lock amount for extra qty
        //   let positionSize = 0n;
        //   if (payload.type === 'MARKET') {
        //     const estimateResult =
        //       side === 'SHORT' ? market.getBuyEstimate(5n, 100n) : market.getSellEstimate(5n, 100n);
        //     if (!estimateResult.success) return { success: false, error: estimateResult.error! };
        //     const estimatedPrice = estimateResult.estimate!;
        //     positionSize = payload.qty * estimatedPrice;
        //   } else {
        //     positionSize = openingQty * payload.price;
        //   }

        //   //lock safe amount instead of charging less and losing money for the exchange
        //   const tax = market.calculatetax(positionSize, 'taker');

        //   const initialMargin = positionSize / payload.leverage + tax;

        //   const lockResponse = this.userManager.lockAmount(payload.userId, initialMargin,payload.orderId);

        //   if (!lockResponse.success) {
        //     return { success: false, error: lockResponse.error! };
        //   }
        // }

        //margin is locked for the extra qty and we are assuming order reserved the closing qty
        //const reserved = openingQty > unreservedQty ? unreservedQty:openingQty;
        //reserveClosedQty
        
        //now we exepmted the margin for the 
        const reserved =  openingQty <= 0 ? payload.qty :unreservedQty;
        market.reserveClosedQty(sameMarketPosition.positionId,payload.orderId,reserved);
        payload.reservedClosedQty = reserved;
        return {
          success: true,
          message: 'reserved qty and reduced if qty greater than the availbel qty for closed',
          openingQty: 0n,
          lockedAmount: 0n,
        };
      }
    } else {
      //no existing position lock for every qty

      if (payload.type === 'MARKET') {
        const estimateResult =
          payload.side === 'SHORT' ? market.getBuyEstimate(5n, 100n) : market.getSellEstimate(5n, 100n);
        if (!estimateResult.success) return { success: false, error: estimateResult.error! };
        const estimatedPrice = estimateResult.estimate!;
        protectionPrice = estimatedPrice;
      }
      const initialMargin = openingLock(market, payload.qty, protectionPrice ?? payload.price, payload.leverage);

      const lockResponse = this.userManager.lockAmount(payload.userId, initialMargin,payload.orderId);

      if (!lockResponse.success) {
        return { success: false, error: lockResponse.error! };
      }
      return {
        success: true,
        message: lockResponse.message!,
        openingQty: payload.qty,
        lockedAmount: initialMargin,
        protectionPrice,
      };
    }
  }

  placeLimitOrder(payload: CreateOrderRequest, market: Market): EngineResponse {
    console.log('placing limit order-');
     const order = new Order(
      payload.orderId,
      payload.userId,
      payload.marketId,
      payload.qty,
      payload.side,
      payload.price,
      payload.leverage,
      'LIMIT',
      0n
    );
    const lockres = this.lockMargin(order, market);
    if (!lockres.success) {
      return rejectOrderResponse(lockres.error, payload);
    }

   

    const response = market.orderbook.matchOrder(order) as {
      event: string;
      payload: any;
    };
    if (response.event === 'ORDER_ACCEPTED') {
      const { updates } = response.payload;
      return acceptOrderResponse(order, updates);
    }
    const matchedOrders = response.payload.matchedOrders;
    if (!matchedOrders) throw new Error('orderfilled/partially is skewed');

    console.log("'executing the matched orders-", matchedOrders);

    matchedOrders.forEach((matchOrder: MatchOrder) => {
      this.matchOrderExecution(matchOrder, market, 'maker');
    });

    console.log('updating resting order to positions is completed and starting the limit order updation');
    let totalTakerDebited = 0n;
    let takerTax = 0n;
    matchedOrders.forEach((matchOrder: MatchOrder,index:number) => {
      let state:'PARTIALLY_FILLED'|'FILLED' = "PARTIALLY_FILLED";
      if(index === matchedOrders.length -1) {
        state = response.event === "ORDER_FILLED" ? "FILLED" : "PARTIALLY_FILLED"};

      const takerFill: MatchOrder = {
          orderId: order.orderId,
          price: matchOrder.price,
          userId: order.userId,
          qtyTransfered: matchOrder.qtyTransfered,
          timestamp: Date.now().toString(),
          leverage: order.leverage,
          side: order.side,
          tax: 0n,
          state:state,
          reservedClosedQty:order.reservedClosedQty
      };
      totalTakerDebited += this.matchOrderExecution(takerFill, market, 'taker');
      takerTax += takerFill.tax;
    });
    console.log('updating the limit order itself is done');

    if(response.event === "ORDER_FILLED"){
      console.log("releasin taker locked amount:")
      this.userManager.releaseLockAmount(order.userId,order.orderId);
    }

    if(response.event === "ORDER_FILLED_PARTIALLY"){

      const remainingQty = order.qty - order.filled;
      const unfilledOpeningQty = remainingQty < lockres.openingQty ? remainingQty : lockres.openingQty;
      const expectedRemainingLocked =
        lockres.openingQty > 0n ? (unfilledOpeningQty * lockres.lockedAmount) / lockres.openingQty : 0n;
      const excessMargin = lockres.lockedAmount - totalTakerDebited - expectedRemainingLocked;
      if (excessMargin > 0n) {
        this.userManager.unlockAmount(order.userId,order.orderId, excessMargin);
      }
    }

    return filledResponse(
      {
        ...response,
        event: `${response.event === 'ORDER_FILLED' ? 'ORDER_FILLED' : 'ORDER_FILLED_PARTIALLY'}`,
        payload: { ...response.payload, matchedOrders },
      } as any,
      order,
      takerTax
    );
  }

  placeMarketOrder(payload: CreateOrderRequest, market: Market): EngineResponse {
    const order = new Order(
      payload.orderId,
      payload.userId,
      payload.marketId,
      payload.qty,
      payload.side,
      0n,
      payload.leverage,
      'MARKET',
      0n
    );
    const lockres = this.lockMargin(order, market);
    if (!lockres.success) {
      return rejectOrderResponse(lockres.error, payload);
    }

    const response = market.orderbook.matchMarketOrder(order, lockres.protectionPrice) as {
      event: string;
      payload: any;
    };

    if (response.event === 'ORDER_REJECTED' ) {
      this.userManager.releaseLockAmount(payload.userId,order.orderId);
      return response as any;
    }
    const matchedOrders = response.payload.matchedOrders;
    if (!matchedOrders) throw new Error('orderfilled partially is skewed');

    matchedOrders.forEach((matchOrder: MatchOrder) => {
      this.matchOrderExecution(matchOrder, market, 'maker');
    });

    let totalTakerDebited = 0n;
    let takerTax = 0n;
    matchedOrders.forEach((matchOrder: MatchOrder,index:number) => {

        let state:'PARTIALLY_FILLED'|'FILLED' = "PARTIALLY_FILLED";
      if(index === matchedOrders.length -1) {
        state = response.event === "ORDER_FILLED" ? "FILLED" : "PARTIALLY_FILLED"};

      const takerFill: MatchOrder = {
          orderId: order.orderId,
          price: matchOrder.price,
          userId: order.userId,
          qtyTransfered: matchOrder.qtyTransfered,
          timestamp: Date.now().toString(),
          leverage: order.leverage,
          side: order.side,
          tax: 0n,
          state:state,
          reservedClosedQty:order.reservedClosedQty
      };
      totalTakerDebited += this.matchOrderExecution(takerFill, market, 'taker');
      takerTax += takerFill.tax;
    });

    if (response.event === 'ORDER_FILLED_PARTIALLY') {
      const remainingQty = order.qty - BigInt(response.payload.filled);
      const unfilledOpeningQty = remainingQty < lockres.openingQty ? remainingQty : lockres.openingQty;
      const expectedRemainingLocked =
        lockres.openingQty > 0n ? (unfilledOpeningQty * lockres.lockedAmount) / lockres.openingQty : 0n;
      const excessMargin = lockres.lockedAmount - totalTakerDebited - expectedRemainingLocked;
      if (excessMargin > 0n) {
        this.userManager.unlockAmount(order.userId,order.orderId, excessMargin);
      }
    } else {
      const excessMargin = lockres.lockedAmount - totalTakerDebited;
      if (excessMargin > 0n) {
        this.userManager.unlockAmount(order.userId,order.orderId, excessMargin);
      }
    }

    // Market orders are immediate-or-cancel: they never rest on the book, so once
    // matching is done nothing may stay locked for them (filled or not).
    this.userManager.releaseLockAmount(order.userId,order.orderId);

    return filledResponse(response as any, order, takerTax);
  }

  placeOrder(requestOrder: CreateOrderRequest): EngineResponse {
    console.log('placing order-', requestOrder);

    if (requestOrder.leverage <= 0n || requestOrder.qty < minQty({ marketId: requestOrder.marketId })) {
      return rejectOrderResponse('invalid constraints', requestOrder);
    }
    const eventId = this.getNextEventId().toString();

    // Liquidation replay guard: skip if this liquidation was already processed
    if (requestOrder.liquidationId) {
      const parts = requestOrder.liquidationId.split(':');
      // format: "lqOrder:{marketId}:{counter}"
      const liqMarketId = parts[1];
      const liqCounterStr = parts[2];
      if (!liqMarketId || !liqCounterStr) {
        return {
          ...rejectOrderResponse('malformed liquidationId', requestOrder),
          eventId,
        };
      }
      const liqCounter = BigInt(liqCounterStr);
      const lastCounter = this.liquidationCounters.get(liqMarketId)!;
      if (lastCounter !== undefined && liqCounter <= lastCounter) {
        return {
          ...rejectOrderResponse('already liquidated on replay', requestOrder),
          eventId,
        };
      }
      this.liquidationCounters.set(liqMarketId, liqCounter);
    }

    const market = this.marketManager.getMarket(requestOrder.marketId);
    if (market === undefined) {
      return {
        ...rejectOrderResponse('market not found', requestOrder),
        eventId,
      };
    }
    const user = this.userManager.foundUser(requestOrder.userId);
    if (user === undefined) {
      return {
        ...rejectOrderResponse('user not found', requestOrder),
        eventId,
      };
    }

    if (requestOrder.type === 'LIMIT') {
      return { ...this.placeLimitOrder(requestOrder, market), eventId };
    }
    return { ...this.placeMarketOrder(requestOrder, market), eventId };
  }
}

function filledResponse(
  payload: {
    event: 'ORDER_FILLED' | 'ORDER_FILLED_PARTIALLY';
    payload: {
      filled: bigint;
      matchedOrders: MatchOrder[];
      updates: { uid: number; bids: string[][]; asks: string[][] };
    };
  },
  order: Order,
  /** The taker's fees as charged fill by fill (each on that fill's notional, price × qty / QTY_SCALE). */
  takerTax: bigint
): EngineResponse {
  return {
    event: payload.event,
    eventId: '0',
    payload: {
      matchedOrders: payload.payload.matchedOrders.map((m) => ({
        ...m,
        price: m.price.toString(),
        leverage: m.leverage.toString(),
        qtyTransfered: m.qtyTransfered.toString(),
        tax: m.tax.toString(),
        reservedClosedQty:m.reservedClosedQty.toString()
      })),
      tax: takerTax.toString(),
      updates: payload.payload.updates,
      ...order,
      originalOpeningQty: order.originalOpeningQty.toString(),
      leverage: order.leverage.toString(),
      initialMargin: order.initialMargin.toString(),
      filled: payload.payload.filled.toString(),
      state: `${payload.event === 'ORDER_FILLED' ? 'FILLED' : 'PARTIALLY_FILLED'}`,
      marketId: order.assetId,
      qty: order.qty.toString(),
      reservedClosedQty:order.reservedClosedQty.toString(),
      price: order.price.toString(),
      
    },
  };
}

/** Margin plus worst-case taker fee to lock for opening `qty` base units at `price` (M1, F2). */
function openingLock(market: Market, qty: bigint, price: bigint, leverage: bigint): bigint {
  return marginFor({ entry: price, qty, leverage }) + market.calculatetax(notional(price, qty), 'taker');
}

/**
 * B3 / M2 / L5: the engine is the authority on leverage.
 * Returns an error message, or null when the leverage is allowed on this market.
 */
export function validateLeverage(leverage: bigint, mmr: bigint): string | null {
  const max = maxLeverage(mmr);
  if (max < MIN_LEVERAGE) return 'leverage not available: maintenance margin is above 50%';
  if (leverage < MIN_LEVERAGE || leverage > max) {
    return `leverage must be between ${MIN_LEVERAGE}x and ${max}x on this market`;
  }
  // 1/L > m, written as one coin at price L with margin 1 so it stays exact.
  if (!isSolventAtOpen({ entry: leverage, qty: QTY_SCALE, initialMargin: 1n, mmr })) {
    return `leverage ${leverage}x would be liquidatable at open`;
  }
  return null;
}
