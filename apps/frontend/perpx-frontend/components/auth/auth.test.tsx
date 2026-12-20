import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { fakeClock, fakeNetwork } from '@/lib/waking/fakes';
import { SignInScreen } from './SignInScreen';
import { StartTestAccount } from './StartTestAccount';

// Where the screens go next. They default to router.replace('/trade'); next/navigation is mocked by another
// test file for the whole run, so these tests pass the step in instead of mocking the router again.
const signedIn = mock(() => {});

type Call = { url: string; init?: RequestInit };
const realFetch = globalThis.fetch;
let calls: Call[] = [];
let answer: (url: string) => { status: number; body: unknown } = () => ({ status: 200, body: {} });

beforeEach(() => {
  calls = [];
  signedIn.mockClear();
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const { status, body } = answer(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  answer = () => ({ status: 200, body: {} });
});

const bodyOf = (call: Call | undefined) => JSON.parse(String(call?.init?.body));

describe('SignInScreen', () => {
  it('should put the test account first and keep username and password behind a click', () => {
    render(<SignInScreen onSignedIn={signedIn} />);

    expect(screen.getByRole('link', { name: 'Open the test account' }).getAttribute('href')).toBe('/start');
    expect(screen.getByRole('button', { name: 'Use username and password' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('should sign in through POST /signin with the session cookie, then open Trade', async () => {
    render(<SignInScreen onSignedIn={signedIn} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use username and password' }));
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret1' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    });

    expect(calls[0]?.url).toEndWith('/signin');
    expect(calls[0]?.init?.credentials).toBe('include');
    expect(bodyOf(calls[0])).toEqual({ username: 'alice', password: 'secret1' });
    expect(signedIn).toHaveBeenCalledTimes(1);
  });

  it("should show the backend's message when sign-in fails, and stay", async () => {
    answer = () => ({ status: 400, body: { message: 'please check your password and username' } });
    render(<SignInScreen onSignedIn={signedIn} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use username and password' }));
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    });

    expect(screen.getByRole('alert').textContent).toBe('please check your password and username');
    expect(signedIn).not.toHaveBeenCalled();
  });

  it('should create an account through POST /signup, then sign in with it', async () => {
    render(<SignInScreen initialMode="create" onSignedIn={signedIn} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret1' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    });

    expect(calls.map((c) => c.url.replace(/^.*\//, '/'))).toEqual(['/signup', '/signin']);
    expect(bodyOf(calls[0])).toEqual({ name: 'Alice', username: 'alice', password: 'secret1' });
    expect(signedIn).toHaveBeenCalledTimes(1);
  });
});

describe('StartTestAccount', () => {
  function start(awake: boolean) {
    const clock = fakeClock(0);
    const net = fakeNetwork(clock);
    if (awake) for (const u of ['p', 'e', 'a']) net.answer(u, 50);
    render(<StartTestAccount deps={{ fetcher: net.fetcher, timers: clock }} urls={{ prices: 'p', engine: 'e', account: 'a' }} onSignedIn={signedIn} />);
    return (ms: number) => act(() => clock.advance(ms));
  }

  it('should skip the Waking screen, open a test account and go to Trade when everything is awake', async () => {
    const advance = start(true);

    await advance(800);

    expect(screen.queryByText('Waking up the exchange')).toBeNull();
    expect(calls[0]?.url).toEndWith('/signin/demo');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.credentials).toBe('include');
    expect(signedIn).toHaveBeenCalledTimes(1);
  });

  it('should wait for the services before creating the account', async () => {
    const advance = start(false);

    await advance(800);

    expect(screen.getByRole('status').textContent).toBe('Waking up the exchange');
    expect(calls).toHaveLength(0);
  });

  it('should explain a refusal and offer to try again', async () => {
    answer = () => ({ status: 429, body: { message: 'Too many test accounts. Try again in a few minutes.' } });
    const advance = start(true);

    await advance(800);

    expect(screen.getByRole('alert').textContent).toBe('Too many test accounts. Try again in a few minutes.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(signedIn).not.toHaveBeenCalled();
  });
});
