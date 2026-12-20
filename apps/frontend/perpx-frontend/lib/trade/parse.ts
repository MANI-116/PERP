/**
 * Reading typed numbers as integers with 8 decimals (USD × 1e8 for money, base units for a quantity).
 */
const DECIMALS = 8;
const SCALE = 10n ** BigInt(DECIMALS);
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;
const GROUPED_NUMBER = /^\d{1,3}(,\d{3})+(\.\d+)?$/;

function split(text: string): { whole: string; fraction: string } | null {
  const trimmed = text.trim();
  if (!PLAIN_NUMBER.test(trimmed) && !GROUPED_NUMBER.test(trimmed)) return null;
  const [whole, fraction = ''] = trimmed.replace(/,/g, '').split('.');
  return { whole, fraction };
}

const toScaled = (whole: string, fraction: string) => BigInt(whole) * SCALE + BigInt(fraction.padEnd(DECIMALS, '0'));

/** Read a typed USD amount ("1,234.5") into engine units, or null if it is not a valid non-negative amount. */
export function parseUsd(text: string): bigint | null {
  const parts = split(text);
  if (!parts || parts.fraction.length > DECIMALS) return null;
  return toScaled(parts.whole, parts.fraction);
}

/** Like parseUsd, but digits past the eighth decimal are dropped (rounded down) instead of refused. */
export function parseRoundedDown(text: string): bigint | null {
  const parts = split(text);
  return parts ? toScaled(parts.whole, parts.fraction.slice(0, DECIMALS)) : null;
}
