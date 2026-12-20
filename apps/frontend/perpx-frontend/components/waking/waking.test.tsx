import { describe, expect, it, mock } from 'bun:test';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { fakeClock, fakeNetwork } from '@/lib/waking/fakes';
import { WAKING_MESSAGES, type ServiceId } from '@/lib/waking/state';
import { WakingFlow } from './WakingFlow';

const URLS: Record<ServiceId, string> = { prices: 'p', engine: 'e', account: 'a' };

/** `before` sets up the network before the first render, because the quick check starts on mount. */
function setup(before: (net: ReturnType<typeof fakeNetwork>) => void = () => {}) {
  const clock = fakeClock(50_000);
  const net = fakeNetwork(clock);
  before(net);
  const onReady = mock((result: { waited: boolean }) => result);
  const view = render(
    <WakingFlow onReady={onReady} urls={URLS} deps={{ fetcher: net.fetcher, timers: clock }} readyText="Ready text.">
      <p>Trade page</p>
    </WakingFlow>,
  );
  const advance = (ms: number) => act(() => clock.advance(ms));
  return { clock, net, onReady, view, advance };
}

const status = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('WakingFlow', () => {
  it('should skip the screen and continue at once when all three answer within 800 ms', async () => {
    const { onReady, advance } = setup((net) => {
      net.answer('p', 100);
      net.answer('e', 200);
      net.answer('a', 700);
    });

    await advance(800);

    expect(onReady).toHaveBeenCalledWith({ waited: false });
    expect(screen.queryByText('Waking up the exchange')).toBeNull();
    expect(screen.getByText('Trade page')).toBeTruthy();
  });

  it('should show the sleeping candles when a service misses the 800 ms window', async () => {
    const { onReady, advance } = setup((net) => {
      net.answer('p', 100);
      net.answer('e', 200);
      // Account hangs.
    });

    await advance(800);

    expect(onReady).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('Waking up the exchange');
    expect(status('Prices')).toBe('Awake');
    expect(status('Engine')).toBe('Awake');
    expect(status('Account')).toBe('Sleeping');
    expect(screen.getByRole('button', { name: 'Account, sleeping' })).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('2');
    expect(screen.getByRole('link', { name: 'Crash the market while you wait' }).getAttribute('href')).toBe('/risk');
  });

  it('should wake a candle only when its own service answers', async () => {
    const { net, advance } = setup();
    await advance(800);
    expect(status('Engine')).toBe('Sleeping');

    net.answer('e', 50);
    // The next check starts 2 s after the first one, and answers 50 ms later.
    await advance(2_100);

    expect(status('Engine')).toBe('Awake');
    expect(status('Prices')).toBe('Sleeping');
    expect(screen.getByRole('button', { name: 'Engine, awake' })).toBeTruthy();
  });

  it('should offer Start trading once all are awake, and continue when pressed', async () => {
    const { net, onReady, advance } = setup();
    await advance(800);
    net.answer('p', 50);
    net.answer('e', 50);
    net.answer('a', 50);
    await advance(2_100);

    expect(screen.getByRole('status').textContent).toBe('Ready when you are');
    expect(screen.getByText('Ready text.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start trading' }));

    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith({ waited: true });
    expect(screen.getByText('Trade page')).toBeTruthy();
  });

  it('should continue by itself 2 seconds after everything is awake', async () => {
    const { net, onReady, advance } = setup();
    await advance(800);
    net.answer('p', 0);
    net.answer('e', 0);
    net.answer('a', 0);
    await advance(2_100);
    expect(screen.getByRole('button', { name: 'Start trading' })).toBeTruthy();
    expect(onReady).not.toHaveBeenCalled();

    await advance(2_000);

    expect(onReady).toHaveBeenCalledWith({ waited: true });
  });

  it('should say Almost there after 60 seconds', async () => {
    const { advance } = setup();
    await advance(800);

    await advance(60_000);

    expect(screen.getByRole('status').textContent).toBe('Almost there');
  });

  it('should offer Try again and the crash simulator after 120 seconds, and wake if a retry succeeds', async () => {
    const { net, advance } = setup();
    await advance(800);
    await advance(120_000);

    expect(screen.getByRole('status').textContent).toBe('Three of them won\u2019t wake up');
    expect(status('Prices')).toBe('Not answering');
    expect(screen.getByRole('link', { name: 'Use the crash simulator instead' }).getAttribute('href')).toBe('/risk');

    net.answer('p', 10);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await advance(100);

    expect(screen.getByRole('status').textContent).toBe('Waking up the exchange');
    expect(status('Prices')).toBe('Awake');
  });

  it('should open one eye for a moment when a sleeping candle is clicked', async () => {
    const { advance } = setup();
    await advance(800);

    fireEvent.click(screen.getByRole('button', { name: 'Engine, sleeping' }));

    expect(status('Engine')).toBe('Five more minutes');
    expect(screen.getByRole('button', { name: 'Engine, sleeping' }).getAttribute('data-state')).toBe('poked');
  });

  it('should rotate the message every 6 seconds', async () => {
    const { advance } = setup();
    await advance(800);
    expect(screen.getByText(WAKING_MESSAGES[0]!)).toBeTruthy();

    await advance(6_000);

    expect(screen.queryByText(WAKING_MESSAGES[0]!)).toBeNull();
    expect(screen.getByText(WAKING_MESSAGES[1]!)).toBeTruthy();
  });
});
