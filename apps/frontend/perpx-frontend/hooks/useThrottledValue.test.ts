import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import { act, renderHook } from "@testing-library/react";

import { useThrottledValue } from "./useThrottledValue";

/**
 * U5: live values reach the screen at most every 250 ms, and the most recent
 * value always lands last. Nothing at the end of a burst is dropped.
 */
describe("useThrottledValue", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function setup(initial: number, interval = 250) {
    return renderHook(({ value }) => useThrottledValue(value, interval), {
      initialProps: { value: initial },
    });
  }

  it("should show the first value immediately", () => {
    const { result } = setup(100);

    expect(result.current).toBe(100);
  });

  it("should hold back a burst of updates until the interval has passed", () => {
    const { result, rerender } = setup(100);

    rerender({ value: 101 });
    rerender({ value: 102 });
    act(() => {
      jest.advanceTimersByTime(249);
    });

    expect(result.current).toBe(100);
  });

  it("should land the latest value of the burst when the interval ends", () => {
    const { result, rerender } = setup(100);

    rerender({ value: 101 });
    rerender({ value: 102 });
    rerender({ value: 103 });
    act(() => {
      jest.advanceTimersByTime(250);
    });

    expect(result.current).toBe(103);
  });

  it("should never update more than once per interval under a steady stream", () => {
    const seen: number[] = [];
    const { rerender } = renderHook(
      ({ value }) => {
        const shown = useThrottledValue(value, 250);
        if (seen[seen.length - 1] !== shown) seen.push(shown);
        return shown;
      },
      { initialProps: { value: 0 } },
    );

    // 20 ticks, 50 ms apart = 1 second of updates at 20 per second.
    for (let tick = 1; tick <= 20; tick += 1) {
      rerender({ value: tick });
      act(() => {
        jest.advanceTimersByTime(50);
      });
    }
    act(() => {
      jest.advanceTimersByTime(250);
    });

    // 1 s / 250 ms = 4 trailing updates, plus the initial value.
    expect(seen.length).toBeLessThanOrEqual(5);
    expect(seen[seen.length - 1]).toBe(20);
  });

  it("should show a change at once when the value was quiet for a full interval", () => {
    const { result, rerender } = setup(100);

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    rerender({ value: 200 });

    expect(result.current).toBe(200);
  });

  it("should not schedule an update when the value goes back to what is shown", () => {
    const { result, rerender } = setup(100);

    rerender({ value: 101 });
    rerender({ value: 100 });
    act(() => {
      jest.advanceTimersByTime(250);
    });

    expect(result.current).toBe(100);
  });

  it("should cancel a pending update on unmount", () => {
    const { rerender, unmount } = setup(100);

    rerender({ value: 101 });
    unmount();

    expect(() => {
      jest.advanceTimersByTime(250);
    }).not.toThrow();
  });
});
