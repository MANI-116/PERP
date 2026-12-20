/**
 * Trade screen calls to the backend. Prices and money in responses are engine units (USD × 1e8) as strings.
 */
import { API_BASE } from '@/lib/config';
import type { Side } from '@repo/domain';

import { quantityToApi } from './quantity';

export type OpenPosition = {
  id: string;
  marketId: string;
  side: Side;
  qty: string;
  avgPrice: string;
  liquidationPrice: string;
  initialMargin: string;
  effectiveLeverage: string;
};

export type OpenOrder = {
  orderId: string;
  marketId: string;
  side: Side;
  type: 'LIMIT' | 'MARKET';
  qty: string;
  filled: string;
  price: string;
  state: string;
};

export type NewOrder = {
  marketId: string;
  side: Side;
  type: 'LIMIT' | 'MARKET';
  leverage: bigint;
  /** Base units (QTY_SCALE per coin); sent as the exact coin decimal. */
  qty: bigint;
  /** Limit price in whole USD (the API rejects decimals); 0 for a market order. */
  priceUsd: bigint;
};

/** A failed request, with the backend's reason when it gave one. */
export class TradeRequestError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...init,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const reason = data?.error ?? data?.message ?? `Request failed (${res.status})`;
    throw new TradeRequestError(typeof reason === 'string' ? reason : 'Request failed');
  }
  return data as T;
}

/** Every open position of the user, across markets (the engine ignores the market in the path). */
export async function fetchOpenPositions(marketId: string): Promise<OpenPosition[]> {
  const data = await request<{ data?: { positions?: OpenPosition[] } }>(`/positions/open/${marketId}`);
  return data.data?.positions ?? [];
}

const LIVE_STATES = new Set(['OPEN', 'PARTIALLY_FILLED', 'FILLED']);

/** A limit order with quantity still waiting on the book. Market orders are immediate-or-cancel and never wait. */
export function isWaitingOrder(order: OpenOrder): boolean {
  return order.type === 'LIMIT' && LIVE_STATES.has(order.state) && BigInt(order.filled) < BigInt(order.qty);
}

export async function fetchOpenOrders(marketId: string): Promise<OpenOrder[]> {
  const data = await request<{ orders?: OpenOrder[] }>(`/orders/open/${marketId}?skip=0&take=50`);
  return (data.orders ?? []).filter(isWaitingOrder);
}

/** The POST /order payload: qty as an exact coin decimal ("0.05"), price in whole USD, "0" for a market order. */
export function orderBody(order: NewOrder) {
  return {
    type: order.type,
    marketId: order.marketId,
    side: order.side,
    leverage: order.leverage.toString(),
    qty: quantityToApi(order.qty),
    price: order.type === 'MARKET' ? '0' : order.priceUsd.toString(),
  };
}

export async function placeOrder(order: NewOrder): Promise<void> {
  const result = await request<{ success?: boolean; error?: string; event?: string }>('/order', {
    method: 'POST',
    body: JSON.stringify(orderBody(order)),
  });
  if (result?.success === false || result?.event === 'ORDER_REJECTED') {
    throw new TradeRequestError(result.error ?? 'The order was rejected');
  }
}

export async function cancelOrder(orderId: string, marketId: string): Promise<void> {
  await request('/order', { method: 'DELETE', body: JSON.stringify({ orderId, marketId }) });
}

/** Close by sending an opposite market order for the whole quantity. The engine trims it so it can never flip. */
export async function closePosition(position: OpenPosition): Promise<void> {
  await placeOrder({
    marketId: position.marketId,
    side: position.side === 'LONG' ? 'SHORT' : 'LONG',
    type: 'MARKET',
    leverage: 1n,
    qty: BigInt(position.qty),
    priceUsd: 0n,
  });
}
