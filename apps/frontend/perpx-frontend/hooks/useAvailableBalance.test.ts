import { afterEach, beforeEach, describe, expect, it, jest, mock } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";

import { BALANCE_POLL_INTERVAL_MS, requestBalanceRefresh, useAvailableBalance } from "./useAvailableBalance";

const originalFetch = globalThis.fetch;

function respondWith(available: string) {
  return new Response(JSON.stringify({ success: true, data: { equity: "0", available, locked: "0" } }));
}

describe("useAvailableBalance", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.useRealTimers();
  });

  it("should return the raw available amount from /equity/available", async () => {
    globalThis.fetch = mock(async () => respondWith("1112800000000")) as unknown as typeof fetch;

    const { result } = renderHook(() => useAvailableBalance(true));

    await waitFor(() => expect(result.current).toBe("1112800000000"));
    const [url, init] = (globalThis.fetch as unknown as ReturnType<typeof mock>).mock.calls[0];
    expect(String(url)).toEndWith("/equity/available");
    expect((init as RequestInit).credentials).toBe("include");
  });

  it("should be null before the first answer, never a fake zero", () => {
    globalThis.fetch = mock(() => new Promise<Response>(() => {})) as unknown as typeof fetch;

    const { result } = renderHook(() => useAvailableBalance(true));

    expect(result.current).toBeNull();
  });

  it("should not ask for a balance when nobody is signed in", () => {
    globalThis.fetch = mock(async () => respondWith("1")) as unknown as typeof fetch;

    renderHook(() => useAvailableBalance(false));

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("should keep the last known balance when a refresh fails", async () => {
    let calls = 0;
    globalThis.fetch = mock(async () => {
      calls += 1;
      if (calls === 1) return respondWith("500");
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useAvailableBalance(true));
    await waitFor(() => expect(result.current).toBe("500"));

    await act(async () => {
      requestBalanceRefresh();
      await Promise.resolve();
    });

    expect(calls).toBeGreaterThanOrEqual(2);
    expect(result.current).toBe("500");
  });

  it("should ignore an answer that is not an integer amount", async () => {
    globalThis.fetch = mock(async () => respondWith("12.5")) as unknown as typeof fetch;

    const { result } = renderHook(() => useAvailableBalance(true));
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current).toBeNull();
  });

  it("should refetch when another screen reports a balance change", async () => {
    let available = "100";
    globalThis.fetch = mock(async () => respondWith(available)) as unknown as typeof fetch;
    const { result } = renderHook(() => useAvailableBalance(true));
    await waitFor(() => expect(result.current).toBe("100"));

    available = "250";
    act(() => requestBalanceRefresh());

    await waitFor(() => expect(result.current).toBe("250"));
  });

  describe("polling", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    it("should poll again after the interval", async () => {
      globalThis.fetch = mock(async () => respondWith("100")) as unknown as typeof fetch;
      renderHook(() => useAvailableBalance(true));
      await act(async () => {
        await Promise.resolve();
      });

      await act(async () => {
        jest.advanceTimersByTime(BALANCE_POLL_INTERVAL_MS);
        await Promise.resolve();
      });

      expect((globalThis.fetch as unknown as ReturnType<typeof mock>).mock.calls.length).toBe(2);
    });

    it("should stop polling after unmount", async () => {
      globalThis.fetch = mock(async () => respondWith("100")) as unknown as typeof fetch;
      const { unmount } = renderHook(() => useAvailableBalance(true));
      await act(async () => {
        await Promise.resolve();
      });

      unmount();
      jest.advanceTimersByTime(BALANCE_POLL_INTERVAL_MS * 3);

      expect((globalThis.fetch as unknown as ReturnType<typeof mock>).mock.calls.length).toBe(1);
    });
  });
});
