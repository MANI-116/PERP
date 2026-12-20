/**
 * Test doubles for the waking logic: a manual clock and a fake network that honours abort signals.
 * Only tests import this file.
 */
import type { HealthFetcher } from "./probes";

/** A manual clock: timers run only when the test advances time. */
export function fakeClock(start = 0) {
  let now = start;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimeout: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: (id: unknown) => {
      timers.delete(id as number);
    },
    pending: () => timers.size,
    /** Move time forward, running due timers in order and letting promises settle in between. */
    async advance(ms: number) {
      const end = now + ms;
      for (;;) {
        await flush();
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = end;
      await flush();
    },
  };
}

export async function flush() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/**
 * A fake network: each URL answers after `delay` ms on the fake clock with `ok`, or never answers.
 * It honours the abort signal like fetch does.
 */
export function fakeNetwork(clock: ReturnType<typeof fakeClock>) {
  const behaviour = new Map<string, { delay: number; ok: boolean } | 'hang' | 'throw'>();
  const requests: string[] = [];
  const fetcher: HealthFetcher = (url, { signal }) => {
    requests.push(url);
    const b = behaviour.get(url) ?? 'hang';
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      if (b === 'hang') return;
      if (b === 'throw') return reject(new TypeError('Failed to fetch'));
      clock.setTimeout(() => resolve({ ok: b.ok }), b.delay);
    });
  };
  return {
    fetcher,
    requests,
    answer(url: string, delay: number, ok = true) {
      behaviour.set(url, { delay, ok });
    },
    hang(url: string) {
      behaviour.set(url, 'hang');
    },
    fail(url: string) {
      behaviour.set(url, 'throw');
    },
  };
}

export type FakeClock = ReturnType<typeof fakeClock>;
