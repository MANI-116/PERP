/** Pure helpers for the Markets list. */

/** Case-insensitive search on the market's name and ticker, keeping the list order. */
export function filterMarkets<T extends { name: string; ticker: string }>(rows: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((row) => row.name.toLowerCase().includes(q) || row.ticker.toLowerCase().includes(q));
}

/**
 * At most `max` evenly spaced points, always keeping the first and the last, so a sparkline stays light
 * however many candles come back and still starts and ends on the real prices.
 */
export function thinPoints<T>(values: readonly T[], max: number): T[] {
  if (values.length <= max) return [...values];
  if (max <= 1) return values.slice(-1);
  const last = values.length - 1;
  return Array.from({ length: max }, (_, i) => values[Math.round((i * last) / (max - 1))]!);
}

/** An SVG path across `width`, highest value at the top. A flat series is drawn through the middle. */
export function sparklinePath(values: readonly number[], width: number, height: number): string {
  if (values.length < 2) return '';
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const n = values.length - 1;
  const y = (v: number) => (hi === lo ? height / 2 : ((hi - v) / (hi - lo)) * height);
  const fmt = (x: number) => String(Math.round(x * 10) / 10);
  return values.map((v, i) => `${i === 0 ? 'M' : 'L'}${fmt((i / n) * width)} ${fmt(y(v))}`).join('');
}
