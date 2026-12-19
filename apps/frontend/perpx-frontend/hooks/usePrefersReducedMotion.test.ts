import { afterEach, describe, expect, it } from "bun:test";
import { act, renderHook } from "@testing-library/react";

import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import { mockReducedMotion } from "@/test/matchMedia";

describe("usePrefersReducedMotion", () => {
  let restore: (() => void) | undefined;

  afterEach(() => {
    restore?.();
  });

  it("should be true when the user asks for reduced motion", () => {
    restore = mockReducedMotion(true).restore;
    const { result } = renderHook(() => usePrefersReducedMotion());

    expect(result.current).toBe(true);
  });

  it("should be false when the user has no motion preference", () => {
    restore = mockReducedMotion(false).restore;
    const { result } = renderHook(() => usePrefersReducedMotion());

    expect(result.current).toBe(false);
  });

  it("should follow the setting when it changes while the page is open", () => {
    const media = mockReducedMotion(false);
    restore = media.restore;
    const { result } = renderHook(() => usePrefersReducedMotion());

    act(() => {
      media.set(true);
    });

    expect(result.current).toBe(true);
  });
});
