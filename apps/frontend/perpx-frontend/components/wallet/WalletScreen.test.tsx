/**
 * Wallet against a mocked API. Engine units: USD × 1e8.
 *   available 1,000, held for orders 250, one position with margin 750 → wallet balance 2,000.00.
 * Add funds must call POST /onramp with whole USD and ask balances to refresh; the withdrawal is simulated and must
 * call no endpoint at all.
 */
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { Provider } from '@/providers/userState';
import { WalletScreen } from './WalletScreen';

const E8 = 100_000_000;
const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];

function api(url: string, init?: RequestInit) {
  calls.push({ url, init });
  if (url.includes('/markets')) return json({ markets: [{ id: 'btc', symbol: 'BTCUSDT' }] });
  if (url.includes('/equity/available')) return json({ data: { available: String(1_000 * E8), locked: String(250 * E8) } });
  if (url.includes('/positions/open/')) {
    return json({
      data: {
        positions: [
          { id: 'p1', marketId: 'btc', side: 'LONG', qty: '1', avgPrice: '1', liquidationPrice: '0', initialMargin: String(750 * E8), effectiveLeverage: '1' },
        ],
      },
    });
  }
  if (url.includes('/onramp')) return json({ success: true, totalAvailable: String(2_000 * E8) });
  return Promise.reject(new Error(`unexpected ${url}`));
}

const realFetch = globalThis.fetch;
beforeEach(() => {
  calls = [];
  globalThis.fetch = mock((input: RequestInfo | URL, init?: RequestInit) => api(String(input), init)) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const renderWallet = () =>
  render(
    <Provider initialUser={{ name: 'Test', isLoggedIn: true, userId: 'u1' }}>
      <WalletScreen />
    </Provider>,
  );

describe('WalletScreen', () => {
  it('should total available, position margin and order margin', async () => {
    renderWallet();
    // 1,000 + 750 + 250 = 2,000.
    expect(await screen.findByRole('img', { name: '2,000.00' })).toBeTruthy();
  });

  it('should add whole-USD test funds through the onramp and refresh balances', async () => {
    const refreshed = mock(() => {});
    window.addEventListener('perpx:balance-changed', refreshed);
    renderWallet();

    fireEvent.click(screen.getByRole('button', { name: '10,000' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 10,000 test USDC' }));

    expect(await screen.findByText('Added 10,000 test USDC.')).toBeTruthy();
    const onramp = calls.find((c) => c.url.endsWith('/onramp'))!;
    expect(onramp.init?.method).toBe('POST');
    expect(JSON.parse(String(onramp.init?.body))).toEqual({ credit: '10000' });
    expect(refreshed).toHaveBeenCalled();
    window.removeEventListener('perpx:balance-changed', refreshed);
  });

  it('should turn the add button off for an amount the onramp would not take', () => {
    renderWallet();
    fireEvent.change(screen.getByLabelText('Or type an amount'), { target: { value: '10.5' } });
    expect((screen.getByRole('button', { name: 'Test funds come in whole USDC.' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('should check a withdrawal without calling any endpoint', async () => {
    renderWallet();
    await screen.findByRole('img', { name: '2,000.00' });
    const before = calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'Try a withdrawal' }));
    fireEvent.change(screen.getByLabelText('Send to address'), { target: { value: '0x' + 'ab'.repeat(20) } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test this withdrawal' }));

    expect(screen.getByText(/This would send 500\.00 USDC\. Nothing was sent/)).toBeTruthy();
    await waitFor(() => expect(calls.slice(before).some((c) => !/equity|positions|markets/.test(c.url))).toBe(false));
  });

  it('should keep Reset turned off with the reason', () => {
    renderWallet();
    expect((screen.getByRole('button', { name: 'Reset account' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Not available yet/)).toBeTruthy();
  });
});
