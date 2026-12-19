import type { Candle } from "@/types";
import { ENGINE_PRICE_SCALE } from "./format";

/**
 * One chart point in the chart library's units: unix seconds and decimal
 * prices. Converting to floating point is fine for drawing; money shown as
 * text must use the exact helpers in format.ts instead.
 */
export type ChartPoint = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

/** Engine candles → chart points, ascending and with one point per time. */
export function toChartPoints(
  candles: readonly Candle[],
  priceScale: number = ENGINE_PRICE_SCALE,
): ChartPoint[] {
  const byTime = new Map<number, ChartPoint>();

  for (const candle of candles) {
    const point: ChartPoint = {
      time: Math.floor(candle.timestamp / 1000),
      open: Number(candle.open) / priceScale,
      high: Number(candle.high) / priceScale,
      low: Number(candle.low) / priceScale,
      close: Number(candle.close) / priceScale,
    };
    const valid = [point.time, point.open, point.high, point.low, point.close].every(
      Number.isFinite,
    );
    // Later copies of a bucket are live updates of it, so they replace it.
    if (valid) byTime.set(point.time, point);
  }

  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/** The points whose time falls inside the `spanMs` ending at `nowMs`. */
export function windowPoints(
  points: readonly ChartPoint[],
  spanMs: number,
  nowMs: number = Date.now(),
): ChartPoint[] {
  const fromSeconds = (nowMs - spanMs) / 1000;
  return points.filter((point) => point.time >= fromSeconds);
}

export type RangeChange = { from: number; to: number; abs: number; pct: number };

/**
 * Change over the range: from the first point's open to the close at `index`
 * (default: the last point, or the hovered one).
 */
export function rangeChange(
  points: readonly ChartPoint[],
  index: number = points.length - 1,
): RangeChange | null {
  const first = points[0];
  const target = points[index];
  if (!first || !target || first.open === 0) return null;

  const abs = target.close - first.open;
  return { from: first.open, to: target.close, abs, pct: (abs / first.open) * 100 };
}
