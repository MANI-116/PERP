'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { ENGINE_PRICE_SCALE, formatUnits } from '@/lib/format';
import { cancelOrder, TradeRequestError, type OpenOrder } from '@/lib/trade/api';
import { formatQuantity } from '@/lib/trade/quantity';

const usd = (value: string) => formatUnits(value, ENGINE_PRICE_SCALE, 2);

type OpenOrdersListProps = {
  orders: OpenOrder[];
  pro: boolean;
  ticker: string;
  onChanged: (message: string) => void;
};

/** Resting orders in this market: price and Cancel; Pro adds size and how much has filled. */
export function OpenOrdersList({ orders, pro, ticker, onChanged }: OpenOrdersListProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function cancel(order: OpenOrder) {
    setBusyId(order.orderId);
    try {
      await cancelOrder(order.orderId, order.marketId);
      onChanged(`Cancelled the order at ${usd(order.price)}.`);
    } catch (failure) {
      onChanged(failure instanceof TradeRequestError ? failure.message : 'Could not cancel the order. Try again.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="pt-9">
      <h2 className="num-lg pb-2.5 text-2xl">Open orders</h2>
      {orders.length === 0 ? (
        <p className="text-muted">No open orders. Choose Limit above to set your own price.</p>
      ) : (
        <ul>
          {orders.map((order) => {
            const long = order.side === 'LONG';
            return (
              <li key={order.orderId} className="flex min-h-20 items-center gap-4 border-t border-line">
                <div className="min-w-0 flex-1 text-lg font-medium">
                  {ticker}
                  <div className={`text-sm font-normal ${long ? 'text-long' : 'text-short'}`}>
                    {long ? 'Long' : 'Short'} limit
                  </div>
                </div>
                {pro && (
                  <>
                    <span className="hidden min-w-0 flex-[0.9] font-medium lg:block">
                      {formatQuantity(BigInt(order.qty))} {ticker}
                      <span className="block text-sm font-normal text-muted">Size</span>
                    </span>
                    <span className="hidden min-w-0 flex-[0.9] font-medium lg:block">
                      {formatQuantity(BigInt(order.filled))} of {formatQuantity(BigInt(order.qty))}
                      <span className="block text-sm font-normal text-muted">Filled</span>
                    </span>
                  </>
                )}
                <div className="min-w-0 flex-[1.3] font-medium">
                  {usd(order.price)}
                  <div className="text-sm font-normal text-muted">Opens at this price</div>
                </div>
                <Button
                  variant="secondary"
                  disabled={busyId === order.orderId}
                  onClick={() => cancel(order)}
                  aria-label={`Cancel the order at ${usd(order.price)}`}
                >
                  {busyId === order.orderId ? 'Cancelling…' : 'Cancel'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
