/**
 * Portfolio against a mocked API. Values worked out by hand (engine units: USD × 1e8, qty base units, 1 coin = 1e8):
 *   available 1,000, held for orders 25, one 0.5 BTC long at 100 with margin 40, last price 140.
 *   PnL = (140 − 100) × 0.5 = +20. Account value = 1,000 + 25 + 40 + 20 = 1,085.00.
 */
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { render, screen } from '@testing-library/react';

import { Provider } from '@/providers/userState';
import { PortfolioScreen } from './PortfolioScreen';

const E8 = 100_000_000;
const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

function api(url: string) {
  if (url.includes('/markets')) {
    return json({ markets: [{ id: 'btc', symbol: 'BTCUSDT', name: 'BTC', scale: '1000000', mmr: '50' }] });
  }
  if (url.includes('/tickers')) return json({ tickers: [{ marketId: 'btc', symbol: 'BTCUSDT', lastPrice: String(140 * E8) }] });
  if (url.includes('/equity/available')) {
    return json({ data: { available: String(1_000 * E8), locked: String(25 * E8), equity: '0' } });
  }
  if (url.includes('/positions/open/')) {
    return json({
      data: {
        positions: [
          {
            id: 'p1',
            marketId: 'btc',
            side: 'LONG',
            qty: '50000000',
            avgPrice: String(100 * E8),
            liquidationPrice: String(60 * E8),
            initialMargin: String(40 * E8),
            effectiveLeverage: '1',
          },
        ],
      },
    });
  }
  if (url.includes('/orders/btc')) {
    return json({
      orders: [
        {
          orderId: 'o1',
          marketId: 'btc',
          side: 'SHORT',
          type: 'LIMIT',
          qty: '5000000',
          filled: '5000000',
          price: String(98_000 * E8),
          state: 'CLOSED',
          createdAt: '2026-12-18T10:00:00.000Z',
        },
        {
          orderId: 'o2',
          marketId: 'btc',
          side: 'LONG',
          type: 'LIMIT',
          qty: '5000000',
          filled: '0',
          price: String(90_000 * E8),
          state: 'OPEN',
          createdAt: '2026-12-19T10:00:00.000Z',
        },
      ],
    });
  }
  return Promise.reject(new Error(`unexpected ${url}`));
}

const realFetch = globalThis.fetch;
beforeEach(() => {
  globalThis.fetch = mock((input: RequestInfo | URL) => api(String(input))) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const renderAs = (isLoggedIn: boolean) =>
  render(
    <Provider initialUser={{ name: 'Test', isLoggedIn, userId: 'u1' }}>
      <PortfolioScreen />
    </Provider>,
  );

describe('PortfolioScreen', () => {
  it('should ask a logged-out visitor to log in', () => {
    renderAs(false);
    expect(screen.getByText('Log in to see your portfolio')).toBeTruthy();
  });

  it('should add cash, order margin, position margin and PnL into the account value', async () => {
    renderAs(true);
    expect(await screen.findByRole('img', { name: '1,085.00' }, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByText('+20.00 USDC on open positions')).toBeTruthy();
  });

  it('should list only orders that are over, with their size in coins', async () => {
    renderAs(true);
    expect(await screen.findByText('Short, limit, 18 Dec')).toBeTruthy();
    expect(screen.getByText('Filled')).toBeTruthy();
    expect(screen.queryByText(/Long, limit/)).toBeNull();
  });

  it('should show an honest empty state instead of an invented value chart', () => {
    renderAs(true);
    expect(screen.getByRole('img', { name: 'Account value over time: not recorded yet' })).toBeTruthy();
  });
});
