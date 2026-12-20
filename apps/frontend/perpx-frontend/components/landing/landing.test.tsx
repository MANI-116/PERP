import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { render, screen } from '@testing-library/react';

import { Landing } from './Landing';

const realFetch = globalThis.fetch;
let requested: string[] = [];

beforeEach(() => {
  requested = [];
  // The backend is asleep: every request fails.
  globalThis.fetch = ((url: string) => {
    requested.push(String(url));
    return Promise.reject(new TypeError('Failed to fetch'));
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('Landing', () => {
  it('should render without the backend, and say it is waiting for a price instead of inventing one', () => {
    render(<Landing isLoggedIn={false} />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Know your exit before you enter');
    expect(screen.getByRole('status').textContent).toContain('Waiting for the live');
    expect(screen.queryByText('Liquidated at')).toBeNull();
  });

  it('should start waking all three services as soon as it loads', () => {
    render(<Landing isLoggedIn={false} />);

    expect(requested.filter((u) => u.endsWith('/health/engine'))).toHaveLength(1);
    expect(requested.filter((u) => u.endsWith('/health/account'))).toHaveLength(1);
    expect(requested.filter((u) => /\/health$/.test(u))).toHaveLength(1);
  });

  it('should open the test account flow for visitors', () => {
    render(<Landing isLoggedIn={false} />);

    expect(screen.getByRole('link', { name: 'Open a test account' }).getAttribute('href')).toBe('/start');
    expect(screen.getByRole('link', { name: 'Log in' }).getAttribute('href')).toBe('/login');
  });

  it('should send signed-in visitors to Trade', () => {
    render(<Landing isLoggedIn />);

    expect(screen.getByRole('link', { name: 'Go to Trade' }).getAttribute('href')).toBe('/trade');
    expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull();
  });
});
