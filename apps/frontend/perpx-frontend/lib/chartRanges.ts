import type { Timeframe } from "./timeframes";

export type ChartRange = "day" | "week" | "month";

const DAY_MS = 86_400_000;

export type ChartRangeSpec = {
  /** Button text. */
  label: string;
  /** Candle interval to request for this range. */
  timeframe: Timeframe;
  /** How far back the range reaches from now. */
  spanMs: number;
  /** Words after the change figure, e.g. "+1.40% in 24 hours". */
  phrase: string;
};

/**
 * Day / Week / Month on the Trade chart. These are rolling windows ending now,
 * so the copy says "in 24 hours", not "today". Each range must fit inside the
 * candles the store keeps (see MAX_CANDLES).
 */
export const CHART_RANGES: Record<ChartRange, ChartRangeSpec> = {
  day: { label: "Day", timeframe: "15m", spanMs: DAY_MS, phrase: "in 24 hours" },
  week: { label: "Week", timeframe: "1h", spanMs: 7 * DAY_MS, phrase: "in 7 days" },
  month: { label: "Month", timeframe: "4h", spanMs: 30 * DAY_MS, phrase: "in 30 days" },
};

export const CHART_RANGE_ORDER: ChartRange[] = ["day", "week", "month"];
