import { describe, expect, it } from 'bun:test';

import {
  AUTO_CONTINUE_MS,
  MESSAGE_EVERY_MS,
  NOT_ANSWERING_AFTER_MS,
  SLOW_AFTER_MS,
  WAKING_MESSAGES,
  applyProbe,
  awakeCount,
  estimateText,
  initialWaking,
  messageIndex,
  phaseOf,
  progressOf,
  retryWaking,
  serviceStatus,
  shouldAutoContinue,
  sleepingServices,
  wakingCopy,
} from './state';

const T0 = 1_000_000;
const allAwake = (at = T0) =>
  applyProbe(applyProbe(applyProbe(initialWaking(T0), 'prices', true, at), 'engine', true, at), 'account', true, at);

describe('waking state: services', () => {
  it('should start with every service sleeping and nothing ready', () => {
    const state = initialWaking(T0);

    expect(state.awake).toEqual({ prices: false, engine: false, account: false });
    expect(state.readyAt).toBeNull();
    expect(awakeCount(state)).toBe(0);
  });

  it('should wake only the service that answered', () => {
    const state = applyProbe(initialWaking(T0), 'engine', true, T0 + 3_000);

    expect(state.awake).toEqual({ prices: false, engine: true, account: false });
    expect(state.readyAt).toBeNull();
  });

  it('should keep a service sleeping when its check fails', () => {
    const state = applyProbe(initialWaking(T0), 'prices', false, T0 + 2_000);

    expect(state.awake.prices).toBe(false);
  });

  it('should keep a woken service awake when a later check fails', () => {
    const woke = applyProbe(initialWaking(T0), 'account', true, T0 + 1_000);

    expect(applyProbe(woke, 'account', false, T0 + 3_000).awake.account).toBe(true);
  });

  it('should be ready at the moment the last service answers', () => {
    let state = applyProbe(initialWaking(T0), 'prices', true, T0 + 3_000);
    state = applyProbe(state, 'engine', true, T0 + 6_500);
    expect(state.readyAt).toBeNull();

    state = applyProbe(state, 'account', true, T0 + 11_000);

    expect(state.readyAt).toBe(T0 + 11_000);
    expect(phaseOf(state, T0 + 11_000)).toBe('ready');
  });

  it('should not move the ready time when a service answers again', () => {
    const ready = allAwake(T0 + 5_000);

    expect(applyProbe(ready, 'prices', true, T0 + 9_000).readyAt).toBe(T0 + 5_000);
  });

  it('should list the services still sleeping, in screen order', () => {
    const state = applyProbe(initialWaking(T0), 'engine', true, T0);

    expect(sleepingServices(state)).toEqual(['prices', 'account']);
  });
});

describe('waking state: phases over time', () => {
  it('should be waking before 60 seconds', () => {
    expect(phaseOf(initialWaking(T0), T0 + SLOW_AFTER_MS - 1)).toBe('waking');
  });

  it('should be slow from 60 seconds', () => {
    expect(SLOW_AFTER_MS).toBe(60_000);
    expect(phaseOf(initialWaking(T0), T0 + 60_000)).toBe('slow');
  });

  it('should be not answering from 120 seconds', () => {
    expect(NOT_ANSWERING_AFTER_MS).toBe(120_000);
    expect(phaseOf(initialWaking(T0), T0 + 119_999)).toBe('slow');
    expect(phaseOf(initialWaking(T0), T0 + 120_000)).toBe('not-answering');
  });

  it('should be ready, not slow, when everything woke after 60 seconds', () => {
    expect(phaseOf(allAwake(T0 + 70_000), T0 + 70_000)).toBe('ready');
  });

  it('should restart the clock but keep woken services on Try again', () => {
    const stuck = applyProbe(initialWaking(T0), 'prices', true, T0 + 1_000);
    const retried = retryWaking(stuck, T0 + 125_000);

    expect(phaseOf(retried, T0 + 125_000)).toBe('waking');
    expect(retried.awake.prices).toBe(true);
    expect(retried.startedAt).toBe(T0 + 125_000);
  });
});

describe('waking state: service labels', () => {
  it('should say Sleeping, Awake, or Not answering after 120 seconds', () => {
    const state = applyProbe(initialWaking(T0), 'prices', true, T0);

    expect(serviceStatus(state, 'prices', T0 + 1_000)).toBe('Awake');
    expect(serviceStatus(state, 'engine', T0 + 1_000)).toBe('Sleeping');
    expect(serviceStatus(state, 'engine', T0 + 120_000)).toBe('Not answering');
    expect(serviceStatus(state, 'prices', T0 + 120_000)).toBe('Awake');
  });

  it('should say Five more minutes while a sleeping candle is poked', () => {
    expect(serviceStatus(initialWaking(T0), 'engine', T0, { poked: true })).toBe('Five more minutes');
  });

  it('should ignore a poke once the service is awake', () => {
    const state = applyProbe(initialWaking(T0), 'engine', true, T0);

    expect(serviceStatus(state, 'engine', T0, { poked: true })).toBe('Awake');
  });
});

describe('waking state: progress line', () => {
  it('should start at zero', () => {
    expect(progressOf(initialWaking(T0), T0)).toBe(0);
  });

  it('should ease forward while nothing has answered', () => {
    const state = initialWaking(T0);

    const a = progressOf(state, T0 + 5_000);
    const b = progressOf(state, T0 + 30_000);

    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
  });

  it('should never reach the end before every service is awake, however long it waits', () => {
    let state = applyProbe(initialWaking(T0), 'prices', true, T0);
    state = applyProbe(state, 'engine', true, T0);

    expect(progressOf(state, T0 + 10 * 60_000)).toBeLessThan(1);
    expect(progressOf(state, T0 + 24 * 3_600_000)).toBeLessThan(1);
  });

  it('should be at least one third per awake service', () => {
    const one = applyProbe(initialWaking(T0), 'prices', true, T0);
    const two = applyProbe(one, 'engine', true, T0);

    expect(progressOf(one, T0)).toBeGreaterThanOrEqual(1 / 3);
    expect(progressOf(two, T0)).toBeGreaterThanOrEqual(2 / 3);
  });

  it('should only move forward as time passes and services wake', () => {
    let state = initialWaking(T0);
    let last = 0;
    for (let t = 0; t <= 150_000; t += 1_000) {
      if (t === 20_000) state = applyProbe(state, 'account', true, T0 + t);
      if (t === 90_000) state = applyProbe(state, 'prices', true, T0 + t);
      const p = progressOf(state, T0 + t);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
  });

  it('should reach the end when everything is awake', () => {
    expect(progressOf(allAwake(T0 + 4_000), T0 + 4_000)).toBe(1);
  });
});

describe('waking state: rotating messages', () => {
  it('should change the message every 6 seconds', () => {
    expect(MESSAGE_EVERY_MS).toBe(6_000);
    const state = initialWaking(T0);

    expect(messageIndex(state, T0)).toBe(0);
    expect(messageIndex(state, T0 + 5_999)).toBe(0);
    expect(messageIndex(state, T0 + 6_000)).toBe(1);
  });

  it('should wrap around after the last message', () => {
    const state = initialWaking(T0);

    expect(messageIndex(state, T0 + WAKING_MESSAGES.length * 6_000)).toBe(0);
  });

  it('should have several messages to rotate through', () => {
    expect(WAKING_MESSAGES.length).toBeGreaterThanOrEqual(3);
    expect(new Set(WAKING_MESSAGES).size).toBe(WAKING_MESSAGES.length);
  });
});

describe('waking state: auto-continue', () => {
  it('should not continue before everything is awake', () => {
    expect(shouldAutoContinue(initialWaking(T0), T0 + 999_999)).toBe(false);
  });

  it('should continue 2 seconds after ready, not before', () => {
    expect(AUTO_CONTINUE_MS).toBe(2_000);
    const ready = allAwake(T0 + 10_000);

    expect(shouldAutoContinue(ready, T0 + 11_999)).toBe(false);
    expect(shouldAutoContinue(ready, T0 + 12_000)).toBe(true);
  });
});

describe('estimateText', () => {
  it('should say about a minute for 45 to 90 seconds', () => {
    expect(estimateText(45)).toBe('about a minute');
    expect(estimateText(60)).toBe('about a minute');
    expect(estimateText(90)).toBe('about a minute');
  });

  it('should round shorter waits to ten seconds', () => {
    expect(estimateText(23)).toBe('about 20 seconds');
    expect(estimateText(36)).toBe('about 40 seconds');
  });

  it('should never promise less than ten seconds', () => {
    expect(estimateText(3)).toBe('about 10 seconds');
  });

  it('should say minutes for longer waits', () => {
    expect(estimateText(150)).toBe('about 3 minutes');
  });
});

describe('wakingCopy', () => {
  it('should explain the nap with the cold-start estimate while waking', () => {
    expect(wakingCopy(initialWaking(T0), T0, 'Ready.')).toEqual({
      heading: 'Waking up the exchange',
      sub: 'The servers nap when nobody is here. It takes about a minute to wake them.',
    });
  });

  it('should reassure after 60 seconds', () => {
    expect(wakingCopy(initialWaking(T0), T0 + 60_000, 'Ready.').heading).toBe('Almost there');
  });

  it('should name the one service that did not answer after 120 seconds', () => {
    let state = applyProbe(initialWaking(T0), 'prices', true, T0);
    state = applyProbe(state, 'engine', true, T0);

    expect(wakingCopy(state, T0 + 120_000, 'Ready.')).toEqual({
      heading: 'One of them won\u2019t wake up',
      sub: 'The account service didn\u2019t answer. Trying again usually fixes it.',
    });
  });

  it('should name every service that did not answer', () => {
    const state = applyProbe(initialWaking(T0), 'account', true, T0);

    expect(wakingCopy(state, T0 + 120_000, 'Ready.')).toEqual({
      heading: 'Two of them won\u2019t wake up',
      sub: 'The prices and engine services didn\u2019t answer. Trying again usually fixes it.',
    });
  });

  it("should use the caller's ready text once everything is awake", () => {
    expect(wakingCopy(allAwake(T0), T0, 'Your test account opens next.')).toEqual({
      heading: 'Ready when you are',
      sub: 'Your test account opens next.',
    });
  });
});
