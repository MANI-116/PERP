'use client';

import type { useOrderBook } from '@/hooks';
import { ENGINE_PRICE_SCALE, formatUnits } from '@/lib/format';
import { formatQuantity } from '@/lib/trade/quantity';

const LEVELS_PER_SIDE = 9;

type Level = { price: number; qty: number; depthPct: number };

const price = (value: number) => formatUnits(BigInt(Math.round(value)), ENGINE_PRICE_SCALE, 2);

/** Cumulative depth from the best price outwards, as a share of the deepest side shown. */
function toLevels(prices: number[], qtyAt: Map<number, number>): Level[] {
  let running = 0;
  const levels = prices.slice(0, LEVELS_PER_SIDE).map((p) => {
    const qty = qtyAt.get(p) ?? 0;
    running += qty;
    return { price: p, qty, depthPct: running };
  });
  return levels;
}

type OrderBookPanelProps = {
  /** The throttled book, shared with the order card. */
  book: ReturnType<typeof useOrderBook>;
  onPickPrice: (usd: string) => void;
};

/** Pro only: the live book. Clicking a price selects Limit and puts the price in the limit price box. */
export function OrderBookPanel({ book, onPickPrice }: OrderBookPanelProps) {
  const { state, orderbook } = book;

  if (state === 'loading') return <p className="px-2.5 text-sm text-muted">Loading the order book…</p>;
  if (state === 'error' || !orderbook)
    return <p className="px-2.5 text-sm text-muted">The order book is unavailable.</p>;

  const asks = toLevels(orderbook.askLevels, orderbook.askLevelsData);
  const bids = toLevels(orderbook.bidLevels, orderbook.bidLevelsData);
  const deepest = Math.max(asks.at(-1)?.depthPct ?? 0, bids.at(-1)?.depthPct ?? 0, 1);
  const bestAsk = orderbook.askLevels[0];
  const bestBid = orderbook.bidLevels[0];
  const spread = bestAsk !== undefined && bestBid !== undefined ? price(bestAsk - bestBid) : '--';

  const row = (level: Level, side: 'ask' | 'bid') => (
    <button
      key={`${side}-${level.price}`}
      type="button"
      onClick={() => onPickPrice(String(Math.round(level.price / ENGINE_PRICE_SCALE)))}
      aria-label={`Use limit price ${price(level.price)}`}
      className="relative flex min-h-[29px] w-full items-center justify-between overflow-hidden rounded-md px-2.5 text-sm hover:bg-surface"
    >
      <span
        className={`absolute bottom-0.5 right-0 top-0.5 rounded opacity-[.13] ${side === 'ask' ? 'bg-short' : 'bg-long'}`}
        style={{ width: `${(level.depthPct / deepest) * 100}%`, transition: 'width .6s var(--ease)' }}
      />
      <span className={`relative ${side === 'ask' ? 'text-short' : 'text-long'}`}>{price(level.price)}</span>
      <span className="relative text-muted">{formatQuantity(BigInt(Math.round(level.qty)))}</span>
    </button>
  );

  return (
    <div>
      <h2 className="px-2.5 pb-2.5 text-[17px] font-medium">Order book</h2>
      <div className="flex justify-between px-2.5 pb-1.5 text-sm text-muted">
        <span>Price</span>
        <span>Size</span>
      </div>
      {asks.length === 0 && bids.length === 0 ? (
        <p className="px-2.5 py-4 text-sm text-muted">No orders on the book yet.</p>
      ) : (
        <>
          {[...asks].reverse().map((level) => row(level, 'ask'))}
          <div className="flex items-baseline justify-between p-2.5">
            <span className="text-xl font-medium">{bestBid !== undefined ? price(bestBid) : '--'}</span>
            <span className="text-sm text-muted">Spread {spread}</span>
          </div>
          {bids.map((level) => row(level, 'bid'))}
        </>
      )}
      <p className="px-2.5 pt-3 text-sm text-muted">Pick a price to use it in your order.</p>
    </div>
  );
}
