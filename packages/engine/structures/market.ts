import { Node } from './dll';
import { PriceLevelObject } from './priceLevelData';
import { Position, type Reduction } from './position';
import { closeBasis, fee, notional, realizedPnl } from '@repo/domain';
import { BidTree } from './bidstree';
import { AskTree } from './askstree';
import { OrderBook } from './orderbook';
import type { OrderSide } from '@repo/types';
import { z } from 'zod';

const marketSnapshotSchema = z.object({
  symbol: z.string(),
  marketId: z.string(),
  markPrice: z.string().transform((p) => BigInt(p)),
  mmr: z.string().transform((p) => BigInt(p)),
  takerRate: z.string().transform((p) => BigInt(p)),
  makerRate: z.string().transform((p) => BigInt(p)),
  taxationScale: z.string().transform((p) => BigInt(p)),
  longsSnapshot: z.array(z.object({ price: z.string(), priceLevelSnapshot: z.string() })),
  longsTreeSnapshot: z.array(z.string()),
  shortsSnapshot: z.array(z.object({ price: z.string(), priceLevelSnapshot: z.string() })),
  shortsTreeSnapshot: z.array(z.string()),
  orderbookSnapshot: z.string(),
});
export class Market {
  public longs: Map<bigint, PriceLevelObject<Position>>;
  public shorts: Map<bigint, PriceLevelObject<Position>>;
  public positionsRef: Map<string, Node<Position>>;
  public longsTree: BidTree;
  public shortsTree: AskTree;
  public orderbook: OrderBook;

  private constructor(
    public symbol: string,
    public marketId: string,
    public markPrice: bigint,
    public mmr: bigint,
    public takerRate: bigint,
    public makerRate: bigint,
    public taxationScale: bigint,
  ) {
    this.longs = new Map<bigint, PriceLevelObject<Position>>();
    this.shorts = new Map<bigint, PriceLevelObject<Position>>();
    this.positionsRef = new Map<string, Node<Position>>();
    this.longsTree = new BidTree();
    this.shortsTree = new AskTree();
    this.orderbook = new OrderBook();
  }

  static create(
    symbol: string,
    marketId: string,
    markPrice: bigint,
    mmr: bigint,
    takerRate: bigint,
    makerRate: bigint,
    taxationScale: bigint,
  ) {
    return new Market(symbol, marketId, markPrice, mmr, takerRate, makerRate, taxationScale);
  }

  giveSnapshot() {
    //symbol,marketId,markPrice,mmr,takerRate,makerRate,taxationScale,longs,shorts,positionsRef,longsTree,shortsTree,orderBook
    //orderbook , longstree, shortsTree have there ownsnapshot and recovery and for position also
    //positionRef need to be created
    const longsSnapshot = Array.from(this.longs.entries()).map((e) => {
      return { price: e[0].toString(), priceLevelSnapshot: e[1].giveSnapshot() };
    });
    const shortsSnapshot = Array.from(this.shorts.entries()).map((e) => {
      return { price: e[0].toString(), priceLevelSnapshot: e[1].giveSnapshot() };
    });
    const longsTreeSnapshot = this.longsTree.clone();
    const shortsTreeSnapshot = this.shortsTree.clone();
    const orderbookSnapshot = this.orderbook.giveSnapshot();

    return JSON.stringify({
      symbol: this.symbol,
      marketId: this.marketId,
      markPrice: this.markPrice.toString(),
      mmr: this.mmr.toString(),
      takerRate: this.takerRate.toString(),
      makerRate: this.makerRate.toString(),
      taxationScale: this.taxationScale.toString(),
      longsSnapshot,
      longsTreeSnapshot,
      shortsSnapshot,
      shortsTreeSnapshot,
      orderbookSnapshot,
    });
  }

  static createFromSnapshot(snapshotString: string) {
    const parseData = marketSnapshotSchema.safeParse(JSON.parse(snapshotString));
    if (!parseData.success) {
      return null;
    }
    const {
      symbol,
      marketId,
      markPrice,
      mmr,
      takerRate,
      makerRate,
      taxationScale,
      longsSnapshot,
      longsTreeSnapshot,
      shortsSnapshot,
      shortsTreeSnapshot,
      orderbookSnapshot,
    } = parseData.data;
    const longsLevelMap = new Map<bigint, PriceLevelObject<Position>>();
    const shortsLevelMap = new Map<bigint, PriceLevelObject<Position>>();
    const positionRef = new Map<string, Node<Position>>();

    for (const level of longsSnapshot) {
      const levelData = PriceLevelObject.createFromSnapShort<Position>(
        level.priceLevelSnapshot,
        Position.createFromSnapshot,
      );
      if (levelData === null) return null;
      const list = levelData.list;
      let current: Node<Position> | null = list.getFirstOrder();
      while (current != null) {
        positionRef.set(current.value.id, current);
        current = current.right;
      }
      longsLevelMap.set(BigInt(level.price), levelData);
    }
    for (const level of shortsSnapshot) {
      const levelData = PriceLevelObject.createFromSnapShort<Position>(
        level.priceLevelSnapshot,
        Position.createFromSnapshot,
      );
      if (levelData === null) return null;
      const list = levelData.list;
      let current: Node<Position> | null = list.getFirstOrder();
      while (current != null) {
        positionRef.set(current.value.id, current);
        current = current.right;
      }
      shortsLevelMap.set(BigInt(level.price), levelData);
    }

    const orderbook = OrderBook.createFromSnapshot(orderbookSnapshot);
    if (!orderbook) return null;

    const newMarket = Market.create(symbol, marketId, markPrice, mmr, takerRate, makerRate, taxationScale);
    newMarket.longs = longsLevelMap;
    newMarket.shorts = shortsLevelMap;
    newMarket.positionsRef = positionRef;
    newMarket.orderbook = orderbook;
    newMarket.longsTree = BidTree.create(longsTreeSnapshot.map((p) => BigInt(p)));
    newMarket.shortsTree = AskTree.create(shortsTreeSnapshot.map((p) => BigInt(p)));

    return newMarket;
  }

  /** F1/F2: fee on a notional (USD × 1e8, already price × qty / QTY_SCALE), rounded up. */
  calculatetax(notionalAmount: bigint, type: 'taker' | 'maker') {
    const taxRate = type === 'taker' ? this.takerRate : this.makerRate;
    return fee(notionalAmount, taxRate, this.taxationScale);
  }

  getBuyEstimate(slippage:bigint,slippageScale:bigint){
    const bestBid = this.orderbook.bidTree.getTop();
 
    if(bestBid === undefined){
      return { success:false,error:"NO BUY ORDERS"};
    }

    const estimate = bestBid - (bestBid*slippage)/slippageScale;
        console.log(`caluculating estimate for market order using slippage:${slippage} and scale ${slippageScale} with bestBuy:${bestBid} and estimate:${estimate}`);

    return { success: true, estimate};

  }

  getSellEstimate(slippage:bigint,slippageScale:bigint){

    const bestAsk = this.orderbook.askTree.getMinAsk();
    if(bestAsk === undefined) return {success:false,error:"NO SELL ORDERS"};

    const estimate = bestAsk + (bestAsk*slippage)/slippageScale;
    console.log(`caluculating estimate for market order using slippage:${slippage} and scale ${slippageScale} with bestAsk:${bestAsk} and estimate:${estimate}`);

    return { success:true, estimate}

  }
  
  /** Volume-weighted price for `qty` base units: Σ(q·p) / Σq is unit-free, so no QTY_SCALE here. */
  calculateEstimatedPrice(qty: bigint, side: OrderSide) {
    let filled = 0n

    let totalLevels = side === 'SHORT' ? this.orderbook.bidTree.getLength() : this.orderbook.askTree.getLength();
    const removedPrices: bigint[] = [];
    let notionalSize = 0n;
    for (let i = 0; i < totalLevels; i++) {
      //get the pricelevel from opposite side
      const priceLevel = side === 'SHORT' ? this.orderbook.bidTree.getTop() : this.orderbook.askTree.getMinAsk();
      if (priceLevel === undefined) {
        console.log('bug: trees length and the actual number of prices are not mapped');
        continue;
      }
      let opSidelevelData = side === 'LONG' ? this.orderbook.asks.get(priceLevel) : this.orderbook.bids.get(priceLevel);
      if (opSidelevelData === undefined) {
        //TODO
        return;
      }

      const requiredQty = qty - filled;
      const availableQty = opSidelevelData.totalQty;
      if (availableQty >= requiredQty) {
        filled += requiredQty;
        notionalSize += requiredQty * priceLevel;
        break;
      } else {
        filled += availableQty;
        notionalSize += availableQty * priceLevel;
        removedPrices.push(priceLevel);
        side === 'SHORT'
          ? this.orderbook.bidTree.removePrice(priceLevel)
          : this.orderbook.askTree.removePrice(priceLevel);
      }
    }
    removedPrices.forEach((p) =>
      side === 'SHORT' ? this.orderbook.bidTree.addPrice(p) : this.orderbook.askTree.addPrice(p),
    );
    if (filled < qty) {
      return 0n; // Insufficient liquidity
    }
    let estimatedPrice = (notionalSize + filled - 1n) / filled;
    if (estimatedPrice === undefined) return 0n;
    return estimatedPrice;
  }

  getMargin(positionId: string) {
    const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };

    const position = positionNode.value;
    return { success: true, margin: position.initialMargin };
  }

  getData<K extends keyof Position>(positionId: string, data: { keys: K[] }) {
    const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };

    const position = positionNode.value;
    const responseData = {} as Pick<Position, K>;
    data.keys.forEach((key) => {
      if (key in position) {
        responseData[key] = position[key];
      }
    });
    return { success: true, data: responseData };
  }

  getSide(positionId: string) {
    const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };

    const position = positionNode.value;
    return { success: true, side: position.side };
  }

  getQty(positionId: string) {
    const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };

    const position = positionNode.value;
    return { success: true, qty: position.qty };
  }

  /**
   * Open interest for this market, in base units (coins × QTY_SCALE).
   *
   * `positionsRef` holds every live position for the market, so
   * summing the open long positions yields the total open
   * contracts (the short side holds the same aggregate). Reading
   * each position's own `qty` avoids relying on price-level
   * bookkeeping, which is not updated by every mutation path.
   */
  getOpenInterest(): bigint {
    let openInterest = 0n;
    for (const positionNode of this.positionsRef.values()) {
      const position = positionNode.value;
      if (position.state === 'CLOSED') continue;
      if (position.side !== 'LONG') continue;
      openInterest += position.qty;
    }
    return openInterest;
  }

 

  reserveClosedQty(positionId:string,orderId:string,qty:bigint){
    const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };

    const position = positionNode.value;
    return position.reserveClosedQty(orderId,qty);


  }

  consumeReservedCloseQty(positionId:string,orderId:string,qty:bigint){
     const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };

    const position = positionNode.value;
    return position.consumeReservedCloseQty(orderId,qty);

  }

  releaseReservedCloseQty(positionId:string,orderId:string){
       const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };

    const position = positionNode.value;
    return position.releaseReservedCloseQty(orderId);

  }

  PartialFillPosition(positionId: string, price: bigint, qty: bigint) {
    const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };

    const position = positionNode.value;
    if (position.qty < qty) {
      return { success: false, message: 'cannot fill the postion , had less qty' };
    }
    // P2: exit notional − released basis (rounded against the trader); margin released pro rata, rounded down.
    const releasedBasis = closeBasis({ side: position.side, basis: position.costBasis, qty: position.qty, closeQty: qty });
    const realizedPnL = realizedPnl({ side: position.side, basis: releasedBasis, exitNotional: notional(price, qty) });
    const releasedMargin = qty === position.qty ? position.initialMargin : (position.initialMargin * qty) / position.qty;
    const settlementAmount = releasedMargin + realizedPnL;

    if (settlementAmount < 0) {
      return { success: false, error: 'liquidate_position', settlementAmountWithoutTax: settlementAmount };
    }
    position.initialMargin -= releasedMargin;
    position.costBasis -= releasedBasis;
    position.qty -= qty;
    if (position.qty === 0n) {
      position.state = 'CLOSED';
    }

    return { success: true, message: 'updated positons', settlementAmount };
  }

  /**
   * Run a mutation on a position and keep the liquidation index right: take it out at its old
   * side and Lp, mutate, and put it back at the new ones unless it closed.
   */
  private reindex<T>(position: Position, mutate: () => T): T {
    const oldLp = position.liquidationPrice;
    position.side === 'SHORT' ? this.removeShort(position, oldLp) : this.removeLong(position, oldLp);
    const result = mutate();
    if (position.state !== 'CLOSED') {
      position.side === 'SHORT' ? this.addShort(position) : this.addLong(position);
    }
    return result;
  }

  /** Same-side fill: `qty` base units costing `fillNotional`, funded with `margin`. */
  increasePosition(positionId: string, qty: bigint, fillNotional: bigint, margin: bigint) {
    const node = this.positionsRef.get(positionId);
    if (!node) throw new Error(`[critical] position not found - ${positionId}`);
    this.reindex(node.value, () => node.value.increase(qty, fillNotional, margin));
  }

  /** Opposite-side fill of `qty ≤ position.qty` base units by `orderId`. */
  reducePosition(positionId: string, orderId: string, qty: bigint): Reduction {
    const node = this.positionsRef.get(positionId);
    if (!node) throw new Error(`[critical] position not found - ${positionId}`);
    return this.reindex(node.value, () => node.value.reduce(qty, orderId));
  }

  updatePositions(orderId:string,reservedClosedQty:bigint,positionId: string, side: OrderSide, userId: string, price: bigint, leverage: bigint, qty: bigint) {
    const positionNode = this.positionsRef.get(positionId);
    if (!positionNode) return { error: ' postion not found', success: false };
    const position = positionNode.value;
    return this.reindex(position, () => position.addFill(price, qty, leverage, side, orderId, reservedClosedQty));
  }

  addLong(position: Position) {
    const liquidationPrice = position.liquidationPrice;

    //if we have the pricelevel
    let levelData = this.longs.get(liquidationPrice);
    let positionRef: Node<Position>;
    if (levelData === undefined) {
      //-->  create the the pricelevel and add postion and add level to the longsTree
      levelData = PriceLevelObject.createFromOrder<Position>(position);
      this.longs.set(liquidationPrice, levelData);
      positionRef = levelData.list.getFirstOrder();
      this.longsTree.addPrice(liquidationPrice);
    } else {
      //-->then added it to the list add postion reference to positionrefmap
      positionRef = new Node<Position>(position);
      // Through the level, so its totalQty and length stay right for snapshot recovery.
      levelData.addNode(positionRef);
    }
    //add the reference to the map
    this.positionsRef.set(positionRef.value.id, positionRef);
    return { message: 'added successfully' };
  }

  addShort(position: Position) {
    const liquidationPrice = position.liquidationPrice;

    //if we have the pricelevel
    let levelData = this.shorts.get(liquidationPrice);
    let positionRef: Node<Position>;
    if (levelData === undefined) {
      //-->  create the the pricelevel and add postion and add level to the longsTree
      levelData = PriceLevelObject.createFromOrder<Position>(position);
      this.shorts.set(liquidationPrice, levelData);
      positionRef = levelData.list.getFirstOrder();
      this.shortsTree.addPrice(liquidationPrice);
    } else {
      //-->then added it to the list add postion reference to positionrefmap
      positionRef = new Node<Position>(position);
      // Through the level, so its totalQty and length stay right for snapshot recovery.
      levelData.addNode(positionRef);
    }
    //add the reference to the map
    this.positionsRef.set(positionRef.value.id, positionRef);
    return { message: 'added successfully' };
  }

  removeShort(position: Position, lp?: bigint) {
    //get the level
    // ******** lp is for the postions which transitioned from the short to long
    //single order remove level,remove ref and remove treePrice check wether positon is long or short
    const level = lp !== undefined ? this.shorts.get(lp) : this.shorts.get(position.liquidationPrice);
    if (level === undefined) {
      return { success: false, message: 'position doesnot exist' };
    }
    //get the reference of the position
    const posRef = this.positionsRef.get(position.id);
    if (posRef === undefined) {
      return { success: false, message: 'no position found' };
    }
    const response = level.removeNode(posRef);
    if (!response.success) {
      //single order ,need to remove the whole level and levelprice in the shorts tree
      console.log('removing level and the pprice in tree');
      this.shorts.delete(position.liquidationPrice);
      this.shortsTree.removePrice(position.liquidationPrice);
      this.positionsRef.delete(position.id);
      return { success: true, message: 'position removed succesfully' };
    }
    this.positionsRef.delete(position.id);
    return { success: true, message: 'removed the postion' };
  }

  removeLong(position: Position, lp?: bigint) {
    //get the level
    //single order remove level,remove ref and remove treePrice
    const level = lp !== undefined ? this.longs.get(lp) : this.longs.get(position.liquidationPrice);
    if (level === undefined) {
      return { success: false, message: 'position doesnot exist' };
    }
    //get the reference of the position
    const posRef = this.positionsRef.get(position.id);
    if (posRef === undefined) {
      return { success: false, message: 'no position found' };
    }
    const response = level.removeNode(posRef);
    if (!response.success) {
      //single order ,need to remove the whole level and levelprice in the longs tree
      console.log('removing level and the pprice in tree');
      this.longs.delete(position.liquidationPrice);
      this.longsTree.removePrice(position.liquidationPrice);
      this.positionsRef.delete(position.id);
      return { success: true, message: 'position removed succesfully' };
    }
    this.positionsRef.delete(position.id);
    return { success: true, message: 'removed the postion' };
  }
  addShortLiquidationPrice(price: bigint) {
    return this.shortsTree.addPrice(price);
  }
  addLongLiquidationPrice(price: bigint) {
    return this.longsTree.addPrice(price);
  }

  /** Take `amount` out of a position's margin (fees). Its liquidation price moves, so reindex it. */
  cutInitialMargin(positionId: string, amount: bigint) {
    const position = this.positionsRef.get(positionId);
    if (!position) throw new Error(`[critical] position not found - ${positionId}`);
    const p = position.value;
    return this.reindex(p, () => {
      const response = p.reduceMargin(amount);
      if (response.success) p.setLiquidationPrice();
      return response;
    });
  }

  /** `qty` in base units; `costBasis` defaults to notional(price, qty). */
  createPosition(userId: string, qty: bigint, price: bigint, side: OrderSide, initialMargin: bigint, costBasis?: bigint) {
    const position = new Position(userId, qty, price, side, this.mmr, this.markPrice, initialMargin, costBasis);

    //add position
    side === 'SHORT' ? this.addShort(position) : this.addLong(position);

    return { positionId: position.id, initialMargin: position.initialMargin };
  }
}
