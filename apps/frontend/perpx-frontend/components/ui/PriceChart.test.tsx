import { afterEach, describe, expect, it, mock } from "bun:test";
import { act, render, screen } from "@testing-library/react";

import type { ChartPoint } from "@/lib/chartData";
import { mockReducedMotion } from "@/test/matchMedia";
import type { ChartMode, PriceChartEngine } from "./priceChartEngine";
import { PriceChart } from "./PriceChart";

/** A stand-in for the canvas chart that records what the component asks of it. */
function fakeEngineFactory() {
  const engines: Array<
    PriceChartEngine & {
      modes: ChartMode[];
      data: ChartPoint[][];
      hover?: (value: number | null) => void;
      lastPoint?: (position: { x: number; y: number } | null) => void;
      destroyed: boolean;
    }
  > = [];

  const factory = mock((_container: HTMLElement, mode: ChartMode) => {
    const engine = {
      modes: [mode],
      data: [] as ChartPoint[][],
      hover: undefined as ((value: number | null) => void) | undefined,
      lastPoint: undefined as ((position: { x: number; y: number } | null) => void) | undefined,
      destroyed: false,
      setPoints(points: ChartPoint[]) {
        engine.data.push(points);
      },
      setMode(next: ChartMode) {
        engine.modes.push(next);
      },
      onHover(handler: (value: number | null) => void) {
        engine.hover = handler;
      },
      onLastPointMove(handler: (position: { x: number; y: number } | null) => void) {
        engine.lastPoint = handler;
      },
      destroy() {
        engine.destroyed = true;
      },
    };
    engines.push(engine);
    return engine;
  });

  return { factory, engines };
}

const points: ChartPoint[] = [
  { time: 1, open: 100, high: 101, low: 99, close: 100.5 },
  { time: 2, open: 100.5, high: 102, low: 100, close: 101.5 },
];

describe("PriceChart", () => {
  let restore: (() => void) | undefined;

  afterEach(() => {
    restore?.();
  });

  it("should create the chart once and switch series when the mode changes (U4)", () => {
    restore = mockReducedMotion(false).restore;
    const { factory, engines } = fakeEngineFactory();
    const { rerender } = render(
      <PriceChart label="Bitcoin price" points={points} mode="line" engineFactory={factory} />,
    );

    rerender(<PriceChart label="Bitcoin price" points={points} mode="candles" engineFactory={factory} />);
    rerender(<PriceChart label="Bitcoin price" points={points} mode="line" engineFactory={factory} />);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(engines[0].modes.slice(-2)).toEqual(["candles", "line"]);
  });

  it("should hand new prices to the same chart", () => {
    restore = mockReducedMotion(false).restore;
    const { factory, engines } = fakeEngineFactory();
    const { rerender } = render(
      <PriceChart label="Bitcoin price" points={points} mode="line" engineFactory={factory} />,
    );
    const next = [...points, { time: 3, open: 101.5, high: 103, low: 101, close: 102 }];

    rerender(<PriceChart label="Bitcoin price" points={next} mode="line" engineFactory={factory} />);

    expect(engines[0].data.at(-1)).toEqual(next);
  });

  it("should report the price under the pointer, and null when it leaves", () => {
    restore = mockReducedMotion(false).restore;
    const { factory, engines } = fakeEngineFactory();
    const onHover = mock<(value: number | null) => void>(() => {});
    render(
      <PriceChart
        label="Bitcoin price"
        points={points}
        mode="line"
        onHover={onHover}
        engineFactory={factory}
      />,
    );

    act(() => engines[0].hover?.(101.25));
    act(() => engines[0].hover?.(null));

    expect(onHover.mock.calls).toEqual([[101.25], [null]]);
  });

  it("should release the chart when it unmounts", () => {
    restore = mockReducedMotion(false).restore;
    const { factory, engines } = fakeEngineFactory();
    const { unmount } = render(
      <PriceChart label="Bitcoin price" points={points} mode="line" engineFactory={factory} />,
    );

    unmount();

    expect(engines[0].destroyed).toBe(true);
  });

  it("should describe itself to assistive technology", () => {
    restore = mockReducedMotion(false).restore;
    const { factory } = fakeEngineFactory();
    render(<PriceChart label="Bitcoin price" points={points} mode="line" engineFactory={factory} />);

    expect(screen.getByRole("img", { name: "Bitcoin price" })).toBeDefined();
  });

  it("should draw in from the left and replay it when the range changes", () => {
    restore = mockReducedMotion(false).restore;
    const { factory } = fakeEngineFactory();
    const { container, rerender } = render(
      <PriceChart label="p" points={points} mode="line" replayKey="day" engineFactory={factory} />,
    );
    const canvas = container.querySelector<HTMLElement>("[data-part='canvas']");
    const first = canvas?.style.animationName;

    rerender(<PriceChart label="p" points={points} mode="line" replayKey="week" engineFactory={factory} />);

    expect(first).toMatch(/^draw-in/);
    expect(canvas?.style.animationName).toMatch(/^draw-in/);
    // A different keyframe name is what restarts a CSS animation without remounting.
    expect(canvas?.style.animationName).not.toBe(first);
  });

  it("should pulse a dot on the last price in the line view only", () => {
    restore = mockReducedMotion(false).restore;
    const { factory, engines } = fakeEngineFactory();
    const { container, rerender } = render(
      <PriceChart label="p" points={points} mode="line" engineFactory={factory} />,
    );

    act(() => engines[0].lastPoint?.({ x: 120, y: 40 }));
    const dot = container.querySelector<HTMLElement>("[data-part='last-point']");
    expect(dot?.style.left).toBe("120px");
    expect(dot?.style.top).toBe("40px");
    expect(container.querySelector("[data-part='pulse']")).not.toBeNull();

    rerender(<PriceChart label="p" points={points} mode="candles" engineFactory={factory} />);
    expect(container.querySelector("[data-part='last-point']")).toBeNull();
  });

  it("should not animate under reduced motion (U6)", () => {
    restore = mockReducedMotion(true).restore;
    const { factory, engines } = fakeEngineFactory();
    const { container } = render(
      <PriceChart label="p" points={points} mode="line" engineFactory={factory} />,
    );

    act(() => engines[0].lastPoint?.({ x: 10, y: 10 }));

    expect(container.querySelector<HTMLElement>("[data-part='canvas']")?.style.animationName).toBe("");
    expect(container.querySelector("[data-part='last-point']")).not.toBeNull();
    expect(container.querySelector("[data-part='pulse']")).toBeNull();
  });
});
