/**
 * Account calls for Portfolio, Wallet and Risk. Money and prices in responses are engine units (USD × 1e8) as
 * strings. Positions and open orders come from lib/trade/api.ts.
 */
import { API_BASE } from '@/lib/config';
import type { OpenPosition } from '@/lib/trade/api';
import type { BackendMarket } from '@/types';
import type { OrderRecord } from './pastOrders';
import type { HeldPosition } from './value';

export class AccountRequestError extends Error {}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { credentials: 'include', signal });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new AccountRequestError(`Request failed (${res.status})`);
  return data as T;
}

const INTEGER = /^-?\d+$/;

/** Available collateral and collateral held for open orders, from GET /equity/available. */
export async function fetchCollateral(signal?: AbortSignal): Promise<{ available: bigint; locked: bigint }> {
  const body = await getJson<{ data?: { available?: unknown; locked?: unknown } }>('/equity/available', signal);
  const { available, locked } = body?.data ?? {};
  if (typeof available !== 'string' || !INTEGER.test(available)) {
    throw new AccountRequestError('The balance could not be read');
  }
  return {
    available: BigInt(available),
    locked: typeof locked === 'string' && INTEGER.test(locked) ? BigInt(locked) : 0n,
  };
}

export async function fetchMarkets(signal?: AbortSignal): Promise<BackendMarket[]> {
  const body = await getJson<{ markets?: BackendMarket[] }>('/markets', signal);
  return body?.markets ?? [];
}

/** Every order of the user in one market, any state, newest first (the API caps a page at 100). */
export async function fetchMarketOrders(marketId: string, signal?: AbortSignal): Promise<OrderRecord[]> {
  const body = await getJson<{ orders?: OrderRecord[] }>(
    `/orders/${encodeURIComponent(marketId)}?skip=0&take=100`,
    signal,
  );
  return body?.orders ?? [];
}

/** Add test funds. `credit` is whole USD; the engine multiplies it by 1e8. Resolves to the new available balance. */
export async function addTestFunds(credit: bigint): Promise<string | null> {
  const res = await fetch(`${API_BASE}/onramp`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credit: credit.toString() }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.success === false) {
    const reason = typeof data?.message === 'string' ? data.message : `Request failed (${res.status})`;
    throw new AccountRequestError(reason);
  }
  return typeof data?.totalAvailable === 'string' ? data.totalAvailable : null;
}

/** An API position with the current price of its market (null when the market has no price yet). */
export function toHeldPosition(position: OpenPosition, mark: bigint | null): HeldPosition {
  return {
    id: position.id,
    marketId: position.marketId,
    side: position.side,
    qty: BigInt(position.qty),
    entry: BigInt(position.avgPrice),
    initialMargin: BigInt(position.initialMargin),
    mark,
  };
}
