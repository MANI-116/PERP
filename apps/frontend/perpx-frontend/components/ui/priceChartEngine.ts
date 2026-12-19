import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type UTCTimestamp,
} from "lightweight-charts";

import type { ChartPoint } from "@/lib/chartData";
import { TOKENS } from "@/lib/tokens";

/** Simple shows a line; Pro shows candles built from the same prices. */
export type ChartMode = "line" | "candles";

export type ChartCoordinate = { x: number; y: number };

/**
 * What PriceChart needs from a chart. Kept small so the component can be
 * tested with a fake, and so the chart library can be swapped.
 */
export interface PriceChartEngine {
  setPoints(points: ChartPoint[]): void;
  setMode(mode: ChartMode): void;
  /** Price under the pointer, or null when the pointer leaves. */
  onHover(handler: (value: number | null) => void): void;
  /** Pixel position of the latest price, for the pulsing dot overlay. */
  onLastPointMove(handler: (position: ChartCoordinate | null) => void): void;
  destroy(): void;
}

export type PriceChartEngineFactory = (
  container: HTMLElement,
  mode: ChartMode,
) => PriceChartEngine;

/** The lightweight-charts implementation used in the app. */
export const createLightweightPriceChart: PriceChartEngineFactory = (container, initialMode) => {
  const chart: IChartApi = createChart(container, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: "transparent" },
      textColor: TOKENS.muted,
      fontFamily: getComputedStyle(container).fontFamily,
      fontSize: 12,
      attributionLogo: false,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: TOKENS.line } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
    crosshair: {
      mode: CrosshairMode.Magnet,
      vertLine: { color: TOKENS["control-line"], width: 1, style: 0, labelVisible: false },
      horzLine: { visible: false, labelVisible: false },
    },
    handleScroll: false,
    handleScale: false,
  });

  const line: ISeriesApi<"Area"> = chart.addSeries(AreaSeries, {
    lineColor: TOKENS.text,
    lineWidth: 2,
    topColor: "rgba(238, 241, 245, 0.05)",
    bottomColor: "rgba(238, 241, 245, 0.05)",
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
  });

  const candles: ISeriesApi<"Candlestick"> = chart.addSeries(CandlestickSeries, {
    upColor: TOKENS.long,
    downColor: TOKENS.short,
    wickUpColor: TOKENS.long,
    wickDownColor: TOKENS.short,
    borderVisible: false,
    priceLineVisible: false,
    lastValueVisible: false,
  });

  let mode = initialMode;
  let points: ChartPoint[] = [];
  let hoverHandler: ((value: number | null) => void) | undefined;
  let lastPointHandler: ((position: ChartCoordinate | null) => void) | undefined;

  const reportLastPoint = () => {
    const last = points.at(-1);
    if (!last || !lastPointHandler) return;
    const x = chart.timeScale().timeToCoordinate(last.time as UTCTimestamp);
    const y = line.priceToCoordinate(last.close);
    lastPointHandler(x === null || y === null ? null : { x, y });
  };

  const applyMode = () => {
    const pro = mode === "candles";
    line.applyOptions({ visible: !pro });
    candles.applyOptions({ visible: pro });
    // Price axis and grid lines are part of the Pro view only.
    chart.applyOptions({
      rightPriceScale: { visible: pro },
      grid: { horzLines: { visible: pro } },
    });
  };

  const crosshairMove = (param: MouseEventParams) => {
    if (!hoverHandler) return;
    if (param.time === undefined || !param.point) {
      hoverHandler(null);
      return;
    }
    const data = param.seriesData.get(mode === "candles" ? candles : line);
    if (!data) {
      hoverHandler(null);
      return;
    }
    hoverHandler("close" in data ? data.close : "value" in data ? data.value : null);
  };

  chart.subscribeCrosshairMove(crosshairMove);
  chart.timeScale().subscribeVisibleLogicalRangeChange(reportLastPoint);
  chart.timeScale().subscribeSizeChange(reportLastPoint);
  applyMode();

  return {
    setPoints(next) {
      points = next;
      line.setData(next.map((p) => ({ time: p.time as UTCTimestamp, value: p.close })));
      candles.setData(
        next.map((p) => ({
          time: p.time as UTCTimestamp,
          open: p.open,
          high: p.high,
          low: p.low,
          close: p.close,
        })),
      );
      chart.timeScale().fitContent();
      reportLastPoint();
    },
    setMode(next) {
      mode = next;
      applyMode();
      reportLastPoint();
    },
    onHover(handler) {
      hoverHandler = handler;
    },
    onLastPointMove(handler) {
      lastPointHandler = handler;
      reportLastPoint();
    },
    destroy() {
      chart.unsubscribeCrosshairMove(crosshairMove);
      chart.remove();
    },
  };
};
