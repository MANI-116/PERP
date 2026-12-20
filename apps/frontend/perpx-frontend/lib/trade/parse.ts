/**
 * Reading typed numbers into engine units. Kept on its own so the order maths modules can share it.
 */
import { PRICE_SCALE } from '@repo/domain';

const MAX_DECIMALS = 8;
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;
const GROUPED_NUMBER = /^\d{1,3}(,\d{3})+(\.\d+)?$/;

/** Read a typed non-negative number ("1,234.5") as an integer × 1e8, or null if it is not one. */
export function parseScaled(text: string): bigint | null {
  const trimmed = text.trim();
  if (!PLAIN_NUMBER.test(trimmed) && !GROUPED_NUMBER.test(trimmed)) return null;

  const [whole, fraction = ''] = trimmed.replace(/,/g, '').split('.');
  if (fraction.length > MAX_DECIMALS) return null;

  return BigInt(whole) * PRICE_SCALE + BigInt(fraction.padEnd(MAX_DECIMALS, '0'));
}

/** Read a typed USD amount ("1,234.5") into engine units, or null if it is not a valid non-negative amount. */
export const parseUsd = parseScaled;
