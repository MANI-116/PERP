import type { IMarket, OrderSide, PositionState } from '@repo/types';
import { z } from 'zod';
import { ceilDiv, closeBasis, initialMargin, liquidationPrice, notional, QTY_SCALE, unrealizedPnl } from '@repo/domain';
import type { Id, GiveSnapshot } from '@repo/types';

export const positionSnapshotSchema = z.object({
  userId: z.string(),
  qty: z.string().transform((p) => BigInt(p)),
  side: z.custom<OrderSide>(),
  id: z.string(),
  state: z.custom<PositionState>(),
  initialMargin: z.string().transform((p) => BigInt(p)),
  avgPrice: z.string().transform((p) => BigInt(p)),
  /** USD × 1e8: the notional this position opened with (snapshot v2+). */
  costBasis: z.string().transform((p) => BigInt(p)),
  mmr: z.string().transform((p) => BigInt(p)),
  markPrice: z.string().transform((p) => BigInt(p)),
  reservedQuantity: z.string().transform((p) => BigInt(p)),
  reservedByOrderId: z.array(z.array(z.string().min(1)).length(2)),
});
type PositionSnapshot = z.infer<typeof positionSnapshotSchema>;

/** What a reduction hands back to the account: margin and the cost basis it carried. */
export type Reduction = { releasedMargin: bigint; releasedBasis: bigint; closed: boolean };

/**
 * A position. `qty` is in base units (coins × QTY_SCALE). `costBasis` is the notional the
 * position opened with (USD × 1e8, the sum of its opening fills' notionals); `avgPrice` is
 * derived from it. Realized PnL is exit notional − released basis, so the two sides of a fill
 * always realize exactly opposite amounts (C1).
 */
export class Position implements GiveSnapshot, Id {
  public id: string;
  public state: PositionState = 'OPEN';
  public unrealizedPnL: bigint;
  public avgPrice: bigint;
  public costBasis: bigint;
  public liquidationPrice: bigint;
  public reservedQuantity: bigint = 0n;
  private reservedByOrderId = new Map<string, bigint>();
  constructor(
    public userId: string,
    public qty: bigint,
    price: bigint,
    public side: OrderSide,
    public mmr: bigint,
    public markPrice: bigint,
    public initialMargin: bigint,
    costBasis?: bigint,
  ) {
    this.id = `${userId + Date.now() + Math.random() * 1e6}`;

    this.avgPrice = price;
    this.costBasis = costBasis ?? notional(price, qty);
    this.unrealizedPnL = 0n;
    this.setUnrealizedPnL();

    this.liquidationPrice = this.computeLiquidationPrice();
  }

  /** Single source of truth shared with the UI preview (@repo/domain, invariant L7). */
  private computeLiquidationPrice(): bigint {
    return liquidationPrice({
      side: this.side,
      entry: this.avgPrice,
      qty: this.qty,
      initialMargin: this.initialMargin,
      mmr: this.mmr,
    });
  }
  reduceMargin(amount: bigint) {
    if (this.initialMargin <= amount) {
      return { success: false, error: `amount need to dedcut :${amount}, available margin:${this.initialMargin}` };
    }
    this.initialMargin -= amount;
    return {
      success: true,
      message: `${amount} is cut from the position margin and remainig margin is ${this.initialMargin}`,
    };
  }

  giveSnapshot() {
    //things need to create the state
    //userId,marketId,qty,side,id,state,initialMargin,avgPrice
    const snapshot = {
      userId: this.userId,
      qty: this.qty.toString(),
      side: this.side,
      id: this.id,
      state: this.state,
      initialMargin: this.initialMargin.toString(),
      avgPrice: this.avgPrice.toString(),
      costBasis: this.costBasis.toString(),
      markPrice: this.markPrice.toString(),
      mmr: this.mmr.toString(),
      reservedQuantity: this.reservedQuantity.toString(),
      // Array.from, not entries().map(): an iterator serializes to {} and loses every reservation.
      reservedByOrderId: Array.from(this.reservedByOrderId, ([orderId, qty]) => [orderId, qty.toString()]),
    };

    return JSON.stringify(snapshot);
  }

  static createFromSnapshot(positionSnapshotstring: string): Position | null {
    const parseData = positionSnapshotSchema.safeParse(JSON.parse(positionSnapshotstring));
    if (!parseData.success) return null;
    const positionSnapshot = parseData.data;

    const {
      userId,
      qty,
      side,
      initialMargin,
      state,
      id,
      avgPrice,
      costBasis,
      mmr,
      markPrice,
      reservedQuantity,
      reservedByOrderId,
    } = positionSnapshot;

    const position = new Position(userId, qty, avgPrice, side, mmr, markPrice, initialMargin, costBasis);
    const reservedByOrdeIdtemp = new Map<string, bigint>();
    reservedByOrderId.forEach((e) => {
      const qty = BigInt(e[1] as string);
      reservedByOrdeIdtemp.set(e[0] as string, qty);
    });

    position.id = id;
    position.state = state;
    position.reservedQuantity = reservedQuantity;
    position.setLiquidationPrice();
    position.setUnrealizedPnL();
    position.reservedByOrderId = reservedByOrdeIdtemp;
    return position;
  }

  /**
   *
   * @param orderId
   * @param qty
   * checks unreserved qty
   * if unreserved qty is smaller than required reject
   * else reserved the wty against the orderId
   */
  reserveClosedQty(orderId: string, qty: bigint) {
    if (qty <= 0) return { success: false, error: 'cannot reserve quantities less than or equal 0' };
    const unreservedQty = this.qty - this.reservedQuantity;

    if (this.reservedQuantity <= this.qty && unreservedQty >= qty) {
      //reserve the qty
      this.reservedByOrderId.set(orderId, qty);
      this.reservedQuantity += qty;
      return { success: true, message: 'qty is reserved' };
    } else {
      return { success: false, error: 'not enough qty to reserve' };
    }
  }

  /**
   *
   * @param orderId
   * @param qty
   *
   * when my positions filled with opposite order decrease the qty of the orderId
   */
  consumeReservedCloseQty(orderId: string, qty: bigint) {
    if (qty <= 0) return { success: false, error: 'cannot reserve quantities less than or equal 0' };
    //get the qty reserved against the order
    const reservedClosedQty = this.reservedByOrderId.get(orderId);

    if (reservedClosedQty === undefined) throw new Error('unreserved order is trying to consume the resrved qty');

    if (qty > reservedClosedQty) throw new Error('order is tring to consume more than it reserved');

    if (this.reservedQuantity < qty)
      throw new Error(
        '[critical] leak in reserved qty allocation, consume qty against order is greater than the cum reservedQty',
      );

    //decrease the qty against the order
    this.reservedByOrderId.set(orderId, reservedClosedQty - qty);
    //decrease the cum reservedqty
    this.reservedQuantity -= qty;

    if (reservedClosedQty - qty === 0n) {
      this.releaseReservedCloseQty(orderId);
      return { success: true, message: 'consumed fully and removed orederId' };
    }

    return { success: true, message: ' consume the orderId' };
  }

  releaseReservedCloseQty(orderId: string) {
    const reservedClosedQty = this.reservedByOrderId.get(orderId);
    if (reservedClosedQty === undefined) throw new Error('unreserved order is trying to consume the resrved qty');

    //safety check : reservedqty <= cum reserved qty
    if (reservedClosedQty > this.reservedQuantity) throw new Error('order is tring to consume more than it reserved');

    //decrease the qty in the cum reserve
    this.reservedQuantity -= reservedClosedQty;

    //delete the orderid

    this.reservedByOrderId.delete(orderId);
    return { success: true, message: 'decremented the reserveqty and deleted the orderId' };
  }

  /** P1 against the trader: s·(mark − entry)·qty / QTY_SCALE rounded down. */
  setUnrealizedPnL() {
    this.unrealizedPnL =
      this.qty === 0n ? 0n : unrealizedPnl({ side: this.side, entry: this.avgPrice, mark: this.markPrice, qty: this.qty });
  }

  setLiquidationPrice() {
    if (this.qty === 0n || this.state === 'CLOSED') {
      throw new Error('qty is zero,we cannot measure of zero qty or state is closed ');
    }
    this.liquidationPrice = this.computeLiquidationPrice();
  }

  setLeverage(leverage: bigint) {}

  /**
   * P3: entry derived from the cost basis, B·QTY_SCALE / q. Rounded up for a long and down
   * for a short, so the liquidation price derived from it errs towards safety.
   */
  private deriveAvgPrice() {
    const scaled = this.costBasis * QTY_SCALE;
    this.avgPrice = this.side === 'LONG' ? ceilDiv(scaled, this.qty) : scaled / this.qty;
  }

  /** Same-side fill: add `qty`, its notional to the basis and its margin. */
  increase(qty: bigint, fillNotional: bigint, margin: bigint) {
    if (qty <= 0n) throw new Error('increase: qty must be positive');
    this.qty += qty;
    this.costBasis += fillNotional;
    this.initialMargin += margin;
    this.deriveAvgPrice();
    this.setUnrealizedPnL();
    this.setLiquidationPrice();
  }

  /**
   * Opposite-side fill of `qty ≤ this.qty`. Releases floor(IM·q′/q) of margin (the remainder stays,
   * so no margin is lost) and the matching cost basis, rounded against the trader (closeBasis).
   * Consumes the order's close reservation, if it holds one. A full close releases everything.
   */
  reduce(qty: bigint, orderId: string): Reduction {
    if (qty <= 0n || qty > this.qty) throw new Error(`reduce: need 0 < qty ≤ ${this.qty}, got ${qty}`);
    const releasedBasis = closeBasis({ side: this.side, basis: this.costBasis, qty: this.qty, closeQty: qty });
    const releasedMargin = qty === this.qty ? this.initialMargin : (this.initialMargin * qty) / this.qty;

    const reserved = this.reservedByOrderId.get(orderId);
    if (reserved !== undefined) {
      if (qty >= reserved || qty === this.qty) this.releaseReservedCloseQty(orderId);
      else this.consumeReservedCloseQty(orderId, qty);
    }

    this.qty -= qty;
    this.costBasis -= releasedBasis;
    this.initialMargin -= releasedMargin;
    if (this.qty === 0n) {
      this.state = 'CLOSED';
      this.unrealizedPnL = 0n;
      return { releasedMargin, releasedBasis, closed: true };
    }
    // Other orders may have reserved more than is now held; never let reservations exceed the position.
    if (this.reservedQuantity > this.qty) this.trimReservations();
    this.setUnrealizedPnL();
    this.setLiquidationPrice();
    return { releasedMargin, releasedBasis, closed: false };
  }

  /** Shrink close reservations (newest first) until they fit the position (O2, O3). */
  private trimReservations() {
    const entries = Array.from(this.reservedByOrderId.entries()).reverse();
    for (const [orderId, reserved] of entries) {
      if (this.reservedQuantity <= this.qty) break;
      const excess = this.reservedQuantity - this.qty;
      const cut = excess < reserved ? excess : reserved;
      if (cut === reserved) this.releaseReservedCloseQty(orderId);
      else this.consumeReservedCloseQty(orderId, cut);
    }
  }

  /** Reserved close quantity held by `orderId` (0 when it holds none). */
  reservedFor(orderId: string): bigint {
    return this.reservedByOrderId.get(orderId) ?? 0n;
  }

  /**
   * Apply a fill at `price` for `qty` base units. Kept for callers that only know the fill;
   * the engine uses increase/reduce directly so it can settle margin, PnL and fees itself.
   * A fill larger than the position flips it in place.
   */
  addFill(
    price: bigint,
    qty: bigint,
    leverage: bigint,
    side: 'LONG' | 'SHORT',
    orderId: string = '',
    reservedClosedQty: bigint = 0n,
  ): Reduction | undefined {
    const fillNotional = notional(price, qty);
    if (side === this.side) {
      this.increase(qty, fillNotional, initialMargin({ entry: price, qty, leverage }));
      return undefined;
    }
    if (qty <= this.qty) return this.reduce(qty, orderId);

    // Reversal: close everything, then open the rest on the other side.
    const closeQty = this.qty;
    const closeNotional = notional(price, closeQty);
    const reduction = this.reduce(closeQty, orderId);
    const openQty = qty - closeQty;
    this.state = 'OPEN';
    this.side = side;
    this.qty = openQty;
    this.avgPrice = price;
    this.costBasis = fillNotional - closeNotional;
    this.initialMargin = initialMargin({ entry: price, qty: openQty, leverage });
    this.setUnrealizedPnL();
    this.setLiquidationPrice();
    return reduction;
  }
}
