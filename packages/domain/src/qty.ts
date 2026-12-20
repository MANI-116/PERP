import { ceilDiv } from './math';
import { QTY_DECIMALS, QTY_SCALE } from './units';

/** A positive decimal with at most QTY_DECIMALS decimals: no sign, exponent, spaces or bare point. */
const COIN_QTY = new RegExp(`^\\d+(\\.\\d{1,${QTY_DECIMALS}})?$`);

/**
 * Convert a decimal coin string ("0.05") to base units (5_000_000n) exactly, without floats.
 * Throws on anything else: more than 8 decimals, zero, negatives, exponents, whitespace.
 */
export function parseQty(coins: string): bigint {
  if (typeof coins !== 'string' || !COIN_QTY.test(coins)) {
    throw new Error(`qty must be a positive decimal with at most ${QTY_DECIMALS} decimals, got "${String(coins)}"`);
  }
  const [whole = '0', frac = ''] = coins.split('.');
  const units = BigInt(whole) * QTY_SCALE + BigInt(frac.padEnd(QTY_DECIMALS, '0'));
  if (units < minQty()) throw new Error(`qty must be at least ${formatQty(minQty())}, got "${coins}"`);
  return units;
}

/** True when `coins` is accepted by parseQty. */
export function isValidQty(coins: unknown): coins is string {
  try {
    parseQty(coins as string);
    return true;
  } catch {
    return false;
  }
}

/** Base units → shortest decimal coin string: 5_000_000n → "0.05". */
export function formatQty(units: bigint): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / QTY_SCALE;
  const frac = (abs % QTY_SCALE).toString().padStart(QTY_DECIMALS, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${frac ? `.${frac}` : ''}`;
}

/**
 * Smallest order quantity on a market, in base units. One base unit (0.00000001 coin) everywhere
 * for now; this is the single place a per-market quantity step will come from.
 */
export function minQty(_market?: { marketId?: string }): bigint {
  return 1n;
}

/**
 * Notional of `qty` base units at `price`, USD × 1e8, rounded up.
 * Both sides of a fill use this same number, so a fill moves exactly N from buyer to seller.
 */
export function notional(price: bigint, qty: bigint): bigint {
  if (price < 0n || qty < 0n) throw new Error('notional: price and qty must not be negative');
  return ceilDiv(price * qty, QTY_SCALE);
}
