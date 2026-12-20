/**
 * Risk screen behaviour that matters to money and the design rules: it works logged out on labelled samples,
 * names what is liquidated, keeps PnL signed (U2), and asks the account for nothing when logged out.
 * The sample maths itself is checked in lib/risk.
 */
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';

import { LOGGED_OUT_USER, Provider } from '@/providers/userState';
import { RiskScreen } from './RiskScreen';

const realFetch = globalThis.fetch;
const fetchMock = mock(() => Promise.reject(new Error('backend asleep')));

beforeEach(() => {
  fetchMock.mockClear();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function renderLoggedOut() {
  return render(
    <Provider initialUser={LOGGED_OUT_USER}>
      <RiskScreen />
    </Provider>,
  );
}

const slider = () => screen.getByRole('slider', { name: 'Move all prices' });

describe('RiskScreen, logged out', () => {
  it('should run on positions labelled as samples', () => {
    renderLoggedOut();

    expect(screen.getByText('Sample')).toBeTruthy();
    expect(screen.getByText(/Sample positions\. Log in/)).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('should not ask for account data', () => {
    renderLoggedOut();

    const urls = fetchMock.mock.calls.map((call) => String((call as unknown[])[0]));
    expect(urls.some((url) => /equity|positions|orders/.test(url))).toBe(false);
  });

  it('should say every position survives with no move', () => {
    renderLoggedOut();
    fireEvent.change(slider(), { target: { value: '0' } });

    expect(screen.getByText('All 3 positions survive.')).toBeTruthy();
  });

  it('should liquidate the 10x sample long in a 15% fall and show it in amber', () => {
    // Sample Bitcoin long, 10x at mmr 5%: Lp is about 5.26% below entry, so −15% is past it.
    renderLoggedOut();
    fireEvent.change(slider(), { target: { value: '-1500' } });

    expect(screen.getByText(/^Bitcoin is liquidated\./)).toBeTruthy();
    expect(screen.getByText('Liquidated').className).toContain('text-liquidation');
  });

  it('should sign every PnL, never relying on colour alone (U2)', () => {
    renderLoggedOut();
    fireEvent.change(slider(), { target: { value: '-300' } });

    expect(screen.getAllByText(/^[+-]\d/)).toHaveLength(3);
  });

  it('should say the insurance fund is not available', () => {
    renderLoggedOut();

    expect(screen.getByText(/Insurance fund: not available yet/)).toBeTruthy();
  });
});
