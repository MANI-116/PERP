import type { Side } from '../units';
import { QTY_SCALE } from '../units';
import { coins, mmrPct, usd } from './units';

/**
 * Builders return plain data (structurally compatible with @repo/types),
 * so this package stays dependency-free. Engine tests adapt them to engine
 * classes in apps/engine/tests/support.
 */

export type MarketData = {
  symbol: string;
  marketId: string;
  markPrice: bigint;
  mmr: bigint;
  takerRate: bigint;
  makerRate: bigint;
  taxationScale: bigint;
};

export type PositionData = {
  side: Side;
  entry: bigint;
  qty: bigint;
  initialMargin: bigint;
  mmr: bigint;
  markPrice: bigint;
};

export type OrderData = {
  orderId: string;
  userId: string;
  marketId: string;
  side: Side;
  type: 'LIMIT' | 'MARKET';
  qty: bigint;
  price: bigint;
  leverage: bigint;
};

let sequence = 0;
const nextId = (prefix: string) => `${prefix}-${++sequence}`;

function ceilDiv(a: bigint, b: bigint): bigint {
  return (a + b - 1n) / b;
}

class MarketBuilder {
  private data: MarketData = {
    symbol: 'BTC-PERP',
    marketId: 'btc',
    markPrice: usd('100'),
    mmr: mmrPct('0.5'),
    takerRate: 5n, // 0.05% at scale 10_000
    makerRate: 2n, // 0.02% at scale 10_000
    taxationScale: 10_000n,
  };
  withId(marketId: string) {
    this.data.marketId = marketId;
    this.data.symbol = marketId;
    return this;
  }
  withMarkPrice(price: bigint) {
    this.data.markPrice = price;
    return this;
  }
  withMmr(mmr: bigint) {
    this.data.mmr = mmr;
    return this;
  }
  withFees(takerRate: bigint, makerRate: bigint, taxationScale: bigint) {
    Object.assign(this.data, { takerRate, makerRate, taxationScale });
    return this;
  }
  build(): MarketData {
    return { ...this.data };
  }
}

class PositionBuilder {
  private data: Omit<PositionData, 'initialMargin'> = {
    side: 'LONG',
    entry: usd('100'),
    qty: coins('1'),
    mmr: mmrPct('0.5'),
    markPrice: usd('100'),
  };
  private lev = 10n;
  private explicitMargin: bigint | null = null;
  long() {
    this.data.side = 'LONG';
    return this;
  }
  short() {
    this.data.side = 'SHORT';
    return this;
  }
  entry(price: bigint) {
    this.data.entry = price;
    this.data.markPrice = price;
    return this;
  }
  mark(price: bigint) {
    this.data.markPrice = price;
    return this;
  }
  /** Base units; use `coins("0.05")`. */
  qty(qty: bigint) {
    this.data.qty = qty;
    return this;
  }
  mmr(mmr: bigint) {
    this.data.mmr = mmr;
    return this;
  }
  leverage(lev: bigint) {
    this.lev = lev;
    this.explicitMargin = null;
    return this;
  }
  margin(amount: bigint) {
    this.explicitMargin = amount;
    return this;
  }
  build(): PositionData {
    // Test data only: margin rounds up so a built position is never under-margined.
    // qty is in base units, so notional = entry × qty / QTY_SCALE.
    const initialMargin = this.explicitMargin ?? ceilDiv(this.data.entry * this.data.qty, QTY_SCALE * this.lev);
    return { ...this.data, initialMargin };
  }
}

class OrderBuilder {
  private data: OrderData = {
    orderId: '',
    userId: 'user-1',
    marketId: 'btc',
    side: 'LONG',
    type: 'LIMIT',
    qty: coins('1'),
    price: usd('100'),
    leverage: 10n,
  };
  id(orderId: string) {
    this.data.orderId = orderId;
    return this;
  }
  by(userId: string) {
    this.data.userId = userId;
    return this;
  }
  on(marketId: string) {
    this.data.marketId = marketId;
    return this;
  }
  long() {
    this.data.side = 'LONG';
    return this;
  }
  short() {
    this.data.side = 'SHORT';
    return this;
  }
  limit(price: bigint) {
    this.data.type = 'LIMIT';
    this.data.price = price;
    return this;
  }
  market() {
    this.data.type = 'MARKET';
    this.data.price = 0n;
    return this;
  }
  qty(qty: bigint) {
    this.data.qty = qty;
    return this;
  }
  leverage(lev: bigint) {
    this.data.leverage = lev;
    return this;
  }
  build(): OrderData {
    return { ...this.data, orderId: this.data.orderId || nextId('order') };
  }
}

export const aMarket = () => new MarketBuilder();
export const aPosition = () => new PositionBuilder();
export const anOrder = () => new OrderBuilder();
