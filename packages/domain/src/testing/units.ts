import { MMR_SCALE, PRICE_SCALE, QTY_SCALE } from '../units';

const DECIMAL = /^-?\d+(\.\d+)?$/;

/**
 * Convert a decimal string to an exact integer at `scale` (a power of ten).
 * Throws instead of rounding: test data must be exactly representable.
 */
function decimalToScaled(value: string, scale: bigint, what: string): bigint {
  if (!DECIMAL.test(value)) throw new Error(`${what}: "${value}" is not a plain decimal`);
  const negative = value.startsWith('-');
  const [whole = '0', frac = ''] = (negative ? value.slice(1) : value).split('.');
  const digits = scale.toString().length - 1;
  if (10n ** BigInt(digits) !== scale) throw new Error(`${what}: scale ${scale} is not a power of ten`);
  if (frac.length > digits && /[1-9]/.test(frac.slice(digits))) {
    throw new Error(`${what}: "${value}" needs more than ${digits} decimals`);
  }
  const scaled = BigInt(whole) * scale + BigInt((frac + '0'.repeat(digits)).slice(0, digits) || '0');
  return negative ? -scaled : scaled;
}

/** USD (or any price) in engine units: `usd("98412.5")` → 9_841_250_000_000n. */
export function usd(value: string): bigint {
  return decimalToScaled(value, PRICE_SCALE, 'usd');
}

/** A coin quantity in base units (QTY_SCALE = 1e8): `coins("0.05")` → 5_000_000n. */
export function coins(value: string): bigint {
  return decimalToScaled(value, QTY_SCALE, 'coins');
}

/** A percentage as the engine's per-mille maintenance margin: `mmrPct("0.5")` → 5n. */
export function mmrPct(pct: string): bigint {
  // pct / 100 × 1000 = pct × 10
  return decimalToScaled(pct, 10n, 'mmrPct') * (MMR_SCALE / 1000n);
}

/** A percentage as a fee rate against `taxationScale`: `feeRatePct("0.05", 10_000n)` → 5n. */
export function feeRatePct(pct: string, taxationScale: bigint): bigint {
  if (taxationScale % 100n !== 0n) throw new Error(`feeRatePct: scale ${taxationScale} must be a multiple of 100`);
  // rate = pct / 100 × scale
  return decimalToScaled(pct, taxationScale / 100n, 'feeRatePct');
}
