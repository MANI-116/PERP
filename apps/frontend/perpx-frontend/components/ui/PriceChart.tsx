"use client";

import { useEffect, useRef, useState } from "react";

import type { ChartPoint } from "@/lib/chartData";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import {
  createLightweightPriceChart,
  type ChartCoordinate,
  type ChartMode,
  type PriceChartEngine,
  type PriceChartEngineFactory,
} from "./priceChartEngine";

type PriceChartProps = {
  /** Accessible name, e.g. "Bitcoin price over 24 hours". */
  label: string;
  points: ChartPoint[];
  /** "line" in Simple, "candles" in Pro. Switching never recreates the chart. */
  mode: ChartMode;
  /** Price under the pointer (null when it leaves), to drive the big number. */
  onHover?: (value: number | null) => void;
  /** Change it (e.g. the selected range) to replay the draw-in animation. */
  replayKey?: string;
  className?: string;
  /** Injected for tests; defaults to lightweight-charts. */
  engineFactory?: PriceChartEngineFactory;
};

/**
 * Price chart for Trade and other screens. Draws in from the left (1.4 s) and
 * pulses the latest price in the line view; both are off under reduced motion.
 */
export function PriceChart({
  label,
  points,
  mode,
  onHover,
  replayKey = "",
  className,
  engineFactory = createLightweightPriceChart,
}: PriceChartProps) {
  const reducedMotion = usePrefersReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<PriceChartEngine | null>(null);
  const onHoverRef = useRef(onHover);
  // The factory and first mode are read once, at creation; later mode
  // changes go through setMode so the chart is never rebuilt.
  const initial = useRef({ engineFactory, mode });
  const [lastPoint, setLastPoint] = useState<ChartCoordinate | null>(null);

  // Two identical keyframes: switching between them restarts the animation
  // without remounting the chart.
  const [replay, setReplay] = useState({ key: replayKey, alternate: false });
  if (replay.key !== replayKey) {
    setReplay({ key: replayKey, alternate: !replay.alternate });
  }

  useEffect(() => {
    onHoverRef.current = onHover;
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const engine = initial.current.engineFactory(container, initial.current.mode);
    engine.onHover((value) => onHoverRef.current?.(value));
    engine.onLastPointMove(setLastPoint);
    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setPoints(points);
  }, [points]);

  useEffect(() => {
    engineRef.current?.setMode(mode);
  }, [mode]);

  return (
    <div role="img" aria-label={label} className={`relative ${className ?? ""}`}>
      <div
        ref={containerRef}
        data-part="canvas"
        className="absolute inset-0"
        style={
          reducedMotion
            ? undefined
            : {
                animationName: replay.alternate ? "draw-in-again" : "draw-in",
                animationDuration: "var(--dur-chart)",
                animationTimingFunction: "var(--ease)",
              }
        }
      />
      {mode === "line" && lastPoint && (
        <div
          data-part="last-point"
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0"
          style={{ left: `${lastPoint.x}px`, top: `${lastPoint.y}px` }}
        >
          {!reducedMotion && (
            <div
              data-part="pulse"
              className="absolute -left-[5px] -top-[5px] h-2.5 w-2.5 rounded-full bg-text"
              style={{ animation: "pulse-dot 2s ease-out infinite" }}
            />
          )}
          <div className="absolute -left-[5px] -top-[5px] h-2.5 w-2.5 rounded-full bg-text" />
        </div>
      )}
    </div>
  );
}
