import { describe, expect, it } from "bun:test";

import type { Candle } from "@/types";
import { CHART_RANGES, type ChartRange } from "./chartRanges";
import { rangeChange, toChartPoints, windowPoints, type ChartPoint } from "./chartData";
import { MAX_CANDLES } from "./candleStore";
import { TIMEFRAME_MS } from "./timeframes";

const SCALE = 100_000_000; // engine prices × 1e8

function candle(timestamp: number, open: string, high: string, low: string, close: string): Candle {
  return { timestamp, open, high, low, close, volume: "0", trades: "0" };
}

function point(time: number, open: number, close: number): ChartPoint {
  return { time, open, high: Math.max(open, close), low: Math.min(open, close), close };
}

describe("toChartPoints", () => {
  it("should convert engine-scaled prices and millisecond times for the chart", () => {
    // 9,705,000,000,000 / 1e8 = 97,050 ; 1,766,000,000,000 ms = 1,766,000,000 s
    const points = toChartPoints(
      [candle(1_766_000_000_000, "9705000000000", "9850000000000", "9700000000000", "9841250000000")],
      SCALE,
    );

    expect(points).toEqual([
      { time: 1_766_000_000, open: 97_050, high: 98_500, low: 97_000, close: 98_412.5 },
    ]);
  });

  it("should sort by time because the chart requires ascending data", () => {
    const points = toChartPoints(
      [
        candle(3_000, "300", "300", "300", "300"),
        candle(1_000, "100", "100", "100", "100"),
        candle(2_000, "200", "200", "200", "200"),
      ],
      100,
    );

    expect(points.map((p) => p.time)).toEqual([1, 2, 3]);
  });

  it("should keep only the latest candle when a time bucket repeats", () => {
    // A live update re-sends the open bucket; the later copy is the truth.
    const points = toChartPoints(
      [candle(1_000, "100", "100", "100", "100"), candle(1_000, "100", "120", "100", "120")],
      100,
    );

    expect(points).toEqual([{ time: 1, open: 1, high: 1.2, low: 1, close: 1.2 }]);
  });

  it("should drop candles with prices that are not numbers rather than draw garbage", () => {
    const points = toChartPoints(
      [candle(1_000, "100", "100", "100", "100"), candle(2_000, "x", "100", "100", "100")],
      100,
    );

    expect(points.length).toBe(1);
  });
});

describe("windowPoints", () => {
  const now = 10_000_000; // ms
  const points = [point(1_000, 1, 1), point(5_000, 2, 2), point(9_000, 3, 3)];

  it("should keep the points inside the range ending now", () => {
    // span 6,000 s back from 10,000 s → from 4,000 s
    expect(windowPoints(points, 6_000_000, now).map((p) => p.time)).toEqual([5_000, 9_000]);
  });

  it("should include a point exactly on the window start", () => {
    expect(windowPoints(points, 5_000_000, now).map((p) => p.time)).toEqual([5_000, 9_000]);
  });
});

describe("rangeChange", () => {
  it("should measure from the first open to the last close", () => {
    // 98,412.5 − 97,050 = 1,362.5 ; 1,362.5 / 97,050 = 1.40391…%
    const change = rangeChange([point(1, 97_050, 97_500), point(2, 97_500, 98_412.5)]);

    expect(change?.from).toBe(97_050);
    expect(change?.to).toBe(98_412.5);
    expect(change?.abs).toBeCloseTo(1_362.5, 10);
    expect(change?.pct).toBeCloseTo(1.40391, 4);
  });

  it("should be negative when the price fell", () => {
    // (3,386.4 − 3,414.4) / 3,414.4 = −0.82005…%
    const change = rangeChange([point(1, 3_414.4, 3_386.4)]);

    expect(change?.pct).toBeCloseTo(-0.82005, 4);
  });

  it("should measure to a hovered point instead of the last one", () => {
    const points = [point(1, 100, 100), point(2, 100, 110), point(3, 110, 90)];

    expect(rangeChange(points, 1)?.pct).toBeCloseTo(10, 10);
  });

  it("should have no change without data or with a zero starting price", () => {
    expect(rangeChange([])).toBeNull();
    expect(rangeChange([point(1, 0, 10)])).toBeNull();
  });
});

describe("chart ranges", () => {
  const ranges = Object.entries(CHART_RANGES) as [ChartRange, (typeof CHART_RANGES)[ChartRange]][];

  it.each(ranges)("should fit the %s range in the candles the store keeps", (_, range) => {
    const candlesNeeded = range.spanMs / TIMEFRAME_MS[range.timeframe];

    expect(candlesNeeded).toBeLessThanOrEqual(MAX_CANDLES);
  });

  it.each(ranges)("should give the %s range enough points to draw a shape", (_, range) => {
    expect(range.spanMs / TIMEFRAME_MS[range.timeframe]).toBeGreaterThanOrEqual(24);
  });

  it("should describe rolling windows honestly rather than calendar periods", () => {
    expect(CHART_RANGES.day.phrase).toBe("in 24 hours");
    expect(CHART_RANGES.week.phrase).toBe("in 7 days");
    expect(CHART_RANGES.month.phrase).toBe("in 30 days");
  });
});
