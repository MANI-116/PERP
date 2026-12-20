import { describe, expect, it } from 'bun:test';

import { healthUrls, nudgeServices, pollServices, probeOnce, quickCheck, type ProbeDeps } from './probes';
import type { ServiceId } from './state';
import { fakeClock, fakeNetwork, flush } from './fakes';

const URLS: Record<ServiceId, string> = { prices: 'p', engine: 'e', account: 'a' };

function setup() {
  const clock = fakeClock(10_000);
  const net = fakeNetwork(clock);
  const deps: ProbeDeps = { fetcher: net.fetcher, timers: clock };
  return { clock, net, deps };
}

describe('healthUrls', () => {
  it('should point Engine and Account at the backend and Prices at the WebSocket server over HTTP', () => {
    expect(healthUrls('https://perpx.fly.dev/api', 'wss://perpx.fly.dev/ws')).toEqual({
      prices: 'https://perpx.fly.dev/ws/health',
      engine: 'https://perpx.fly.dev/api/health/engine',
      account: 'https://perpx.fly.dev/api/health/account',
    });
  });

  it('should work for the local ports and tolerate trailing slashes', () => {
    expect(healthUrls('http://localhost:3001/', 'ws://localhost:3002/')).toEqual({
      prices: 'http://localhost:3002/health',
      engine: 'http://localhost:3001/health/engine',
      account: 'http://localhost:3001/health/account',
    });
  });
});

describe('probeOnce', () => {
  it('should be awake when the endpoint answers 200 in time', async () => {
    const { clock, net, deps } = setup();
    net.answer('e', 100);

    const result = probeOnce('e', deps, 1_500);
    await clock.advance(100);

    expect(await result).toBe(true);
  });

  it('should be asleep when the endpoint answers 503', async () => {
    const { clock, net, deps } = setup();
    net.answer('e', 100, false);

    const result = probeOnce('e', deps, 1_500);
    await clock.advance(100);

    expect(await result).toBe(false);
  });

  it('should be asleep when the network fails', async () => {
    const { clock, net, deps } = setup();
    net.fail('e');

    const result = probeOnce('e', deps, 1_500);
    await clock.advance(0);

    expect(await result).toBe(false);
  });

  it('should abort and be asleep at its own timeout', async () => {
    const { clock, net, deps } = setup();
    net.hang('e');
    let settled = null as boolean | null;

    void probeOnce('e', deps, 1_500).then((ok) => (settled = ok));
    await clock.advance(1_499);
    expect(settled).toBeNull();
    await clock.advance(1);

    expect(settled).toBe(false);
    expect(clock.pending()).toBe(0);
  });
});

describe('quickCheck', () => {
  it('should pass when all three answer within 800 ms', async () => {
    const { clock, net, deps } = setup();
    net.answer('p', 120);
    net.answer('e', 300);
    net.answer('a', 790);

    const result = quickCheck(URLS, deps);
    await clock.advance(800);

    expect(await result).toEqual({ allAwake: true, awake: { prices: true, engine: true, account: true } });
  });

  it('should fail at 800 ms when one service is slower, and report which ones answered', async () => {
    const { clock, net, deps } = setup();
    net.answer('p', 120);
    net.answer('e', 300);
    net.answer('a', 2_000);

    const result = quickCheck(URLS, deps);
    await clock.advance(800);

    expect(await result).toEqual({ allAwake: false, awake: { prices: true, engine: true, account: false } });
  });

  it('should check the three services at the same time, not one after another', async () => {
    const { net, deps } = setup();

    void quickCheck(URLS, deps);
    await flush();

    expect(net.requests.sort()).toEqual(['a', 'e', 'p']);
  });
});

describe('pollServices', () => {
  it('should check every sleeping service every 2 seconds', async () => {
    const { clock, net, deps } = setup();
    const stop = pollServices({ urls: URLS, deps, onResult: () => {} });

    await clock.advance(0);
    expect(net.requests.filter((u) => u === 'e')).toHaveLength(1);
    await clock.advance(2_000);
    expect(net.requests.filter((u) => u === 'e')).toHaveLength(2);
    await clock.advance(2_000);
    expect(net.requests.filter((u) => u === 'e')).toHaveLength(3);
    stop();
  });

  it('should report each service on its own, so one slow service does not hold the others back', async () => {
    const { clock, net, deps } = setup();
    net.hang('p');
    net.answer('e', 50);
    net.answer('a', 50);
    const results: [ServiceId, boolean, number][] = [];

    const stop = pollServices({ urls: URLS, deps, onResult: (id, ok) => results.push([id, ok, clock.now()]) });
    await clock.advance(60);

    expect(results).toEqual([
      ['engine', true, 10_050],
      ['account', true, 10_050],
    ]);
    stop();
  });

  it('should stop checking a service once it is awake', async () => {
    const { clock, net, deps } = setup();
    net.answer('e', 10);
    const stop = pollServices({ urls: URLS, deps, onResult: () => {} });

    await clock.advance(10_000);

    expect(net.requests.filter((u) => u === 'e')).toHaveLength(1);
    stop();
  });

  it('should skip services that are already awake', async () => {
    const { clock, net, deps } = setup();
    const stop = pollServices({ urls: URLS, deps, onResult: () => {}, skip: ['prices', 'account'] });

    await clock.advance(0);

    expect(net.requests).toEqual(['e']);
    stop();
  });

  it('should keep a 2 second rhythm even when a check takes time to time out', async () => {
    const { clock, net, deps } = setup();
    net.hang('e');
    const stop = pollServices({ urls: URLS, deps, onResult: () => {} });

    // Starts at 0, 2 s, 4 s and 6 s, although each one waits 1.5 s for its timeout.
    await clock.advance(6_000);

    expect(net.requests.filter((u) => u === 'e')).toHaveLength(4);
    stop();
  });

  it('should stop everything, timers included, when stopped', async () => {
    const { clock, net, deps } = setup();
    const results: unknown[] = [];
    const stop = pollServices({ urls: URLS, deps, onResult: (...r) => results.push(r) });
    await clock.advance(100);
    net.answer('e', 10);

    stop();
    await clock.advance(10_000);

    expect(results).toEqual([]);
    expect(clock.pending()).toBe(0);
  });
});

describe('nudgeServices', () => {
  it('should send one request to each service and not wait for the answers', () => {
    const { net, deps } = setup();

    const returned = nudgeServices(URLS, deps.fetcher);

    expect(returned).toBeUndefined();
    expect(net.requests.sort()).toEqual(['a', 'e', 'p']);
  });

  it('should swallow network errors', async () => {
    const { net, deps } = setup();
    net.fail('p');
    net.fail('e');
    net.fail('a');

    nudgeServices(URLS, deps.fetcher);
    await flush();

    expect(net.requests).toHaveLength(3);
  });
});
