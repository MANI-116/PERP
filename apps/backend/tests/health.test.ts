/**
 * A health probe answers quickly whatever the service does: awake only when the real check passed in time.
 * One slow check is shared by every caller, so a waking frontend never piles requests onto the engine stream.
 */
import { describe, expect, it } from 'bun:test';
import { createProbe } from '../src/health';

const never = () => new Promise<boolean>(() => {});
const after = (ms: number, value: boolean) => () =>
  new Promise<boolean>((resolve) => setTimeout(() => resolve(value), ms));

describe('createProbe', () => {
  it('should report awake when the check passes within the timeout', async () => {
    const probe = createProbe(async () => true, { timeoutMs: 50 });

    expect(await probe()).toBe(true);
  });

  it('should report not awake when the check says no', async () => {
    const probe = createProbe(async () => false, { timeoutMs: 50 });

    expect(await probe()).toBe(false);
  });

  it('should report not awake when the check throws', async () => {
    const probe = createProbe(
      async () => {
        throw new Error('connection refused');
      },
      { timeoutMs: 50 },
    );

    expect(await probe()).toBe(false);
  });

  it('should give up at the timeout when the check hangs', async () => {
    const probe = createProbe(never, { timeoutMs: 30 });
    const started = performance.now();

    expect(await probe()).toBe(false);
    // Allow scheduling slack, but nowhere near "waits for the service".
    expect(performance.now() - started).toBeLessThan(250);
  });

  it('should report not awake when the check passes only after the timeout', async () => {
    const probe = createProbe(after(120, true), { timeoutMs: 20 });

    expect(await probe()).toBe(false);
  });

  it('should share one running check between callers that arrive together', async () => {
    let runs = 0;
    const probe = createProbe(
      async () => {
        runs += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return true;
      },
      { timeoutMs: 100 },
    );

    const answers = await Promise.all([probe(), probe(), probe()]);

    expect(answers).toEqual([true, true, true]);
    expect(runs).toBe(1);
  });

  it('should run a fresh check after a timed-out one, instead of waiting on the hung one', async () => {
    let runs = 0;
    const probe = createProbe(
      () => {
        runs += 1;
        return runs === 1 ? never() : Promise.resolve(true);
      },
      { timeoutMs: 20 },
    );

    expect(await probe()).toBe(false);
    expect(await probe()).toBe(true);
    expect(runs).toBe(2);
  });

  it('should reuse an awake answer for cacheMs, then check again', async () => {
    let now = 1_000;
    let runs = 0;
    const probe = createProbe(
      async () => {
        runs += 1;
        return true;
      },
      { timeoutMs: 50, cacheMs: 1_000, now: () => now },
    );

    await probe();
    now += 999;
    await probe();
    expect(runs).toBe(1);

    now += 1;
    await probe();
    expect(runs).toBe(2);
  });

  it('should never cache a not-awake answer', async () => {
    let runs = 0;
    const probe = createProbe(
      async () => {
        runs += 1;
        return runs > 1;
      },
      { timeoutMs: 50, cacheMs: 60_000, now: () => 0 },
    );

    expect(await probe()).toBe(false);
    expect(await probe()).toBe(true);
  });
});
