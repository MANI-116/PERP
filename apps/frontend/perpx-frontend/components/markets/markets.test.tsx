import { afterEach, describe, expect, it } from 'bun:test';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { MarketsScreen } from './MarketsScreen';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const market = (id: string, symbol: string) => ({
  id, name: symbol, symbol, slug: symbol, scale: '1000000', markPrice: '0', lastPrice: null,
  takerRate: '10', makerRate: '5', mmr: '50',
});
const ticker = (marketId: string, lastPrice: string, change24h: number, open24h: string | null) => ({
  marketId, name: '', symbol: '', scale: '1000000', lastPrice, markPrice: '0', open24h, high24h: null,
  low24h: null, volume24h: '0', trades24h: '0', openInterest: null, change24h, change24hAbs: null,
});

function serve(routes: Record<string, unknown>) {
  globalThis.fetch = (async (url: string) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '').split('?')[0]!;
    const body = routes[path];
    if (body === undefined) return new Response('{}', { status: 404 });
    if (body instanceof Error) throw body;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
}

const LIVE = {
  '/markets': { markets: [market('m-btc', 'BTCUSDT'), market('m-doge', 'DOGEUSDT')] },
  '/tickers': {
    tickers: [ticker('m-btc', '9841250000000', 1.4, '9705000000000'), ticker('m-doge', '32140000', -4.05, '33500000')],
  },
  '/candles/m-btc': { data: [] },
  '/candles/m-doge': { data: [] },
};

const rows = () => screen.getAllByRole('link');

describe('MarketsScreen', () => {
  it('should list every market with its price and signed 24h change, linking to Trade', async () => {
    serve(LIVE);
    render(<MarketsScreen />);

    await waitFor(() => expect(screen.getByText('98,412.50')).toBeTruthy());

    expect(rows().map((r) => r.getAttribute('href'))).toEqual(['/trade/BTCUSDT', '/trade/DOGEUSDT']);
    expect(within(rows()[0]!).getByText('Bitcoin')).toBeTruthy();
    expect(within(rows()[0]!).getByText('+1.40%')).toBeTruthy();
    // Under 10 USD a price keeps four places.
    expect(within(rows()[1]!).getByText('0.3214')).toBeTruthy();
    expect(within(rows()[1]!).getByText('-4.05%')).toBeTruthy();
  });

  it('should say when a market had no trades today instead of showing +0.00%', async () => {
    serve({ ...LIVE, '/tickers': { tickers: [ticker('m-btc', '9841250000000', 0, null)] } });
    render(<MarketsScreen />);

    await waitFor(() => expect(screen.getByText('No trades today')).toBeTruthy());
  });

  it('should filter by name or ticker as you type', async () => {
    serve(LIVE);
    render(<MarketsScreen />);
    await waitFor(() => expect(rows()).toHaveLength(2));

    fireEvent.change(screen.getByLabelText('Find a market'), { target: { value: 'doge' } });

    expect(rows().map((r) => r.getAttribute('href'))).toEqual(['/trade/DOGEUSDT']);
  });

  it('should suggest only markets that exist when nothing matches', async () => {
    serve(LIVE);
    render(<MarketsScreen />);
    await waitFor(() => expect(rows()).toHaveLength(2));

    fireEvent.change(screen.getByLabelText('Find a market'), { target: { value: 'zzz' } });

    expect(screen.getByText('No market matches that name. Try BTC, DOGE.')).toBeTruthy();
  });

  it('should say so, and offer a retry, when the list does not load', async () => {
    serve({ '/markets': new TypeError('Failed to fetch'), '/tickers': { tickers: [] } });
    render(<MarketsScreen />);

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('did not load'));
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('should say when no markets are listed', async () => {
    serve({ '/markets': { markets: [] }, '/tickers': { tickers: [] } });
    render(<MarketsScreen />);

    await waitFor(() => expect(screen.getByText('No markets are listed yet.')).toBeTruthy());
  });
});
