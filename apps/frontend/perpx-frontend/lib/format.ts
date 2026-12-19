/**
 * Engine trade/order/candle/position prices are stored as
 * integers scaled by 1e8 (see `apps/engine/engineManager.ts`),
 * independent of `market.scale` which is the engine's
 * taxation scale. Display code must divide them by this.
 */
export const ENGINE_PRICE_SCALE = 100_000_000;

/**
 * `market.scale` is a divisor (e.g. 1_000_000), not a
 * decimal count. Backend values are scaled integers and
 * must be divided by it before display.
 */
export function scaleDivisor(
  scale: string | number | bigint,
): number {
  const value = Number(scale);

  return value > 0 ? value : 1;
}

export function scaleDecimals(
  divisor: number,
): number {
  const log = Math.log10(divisor);

  return Number.isInteger(log) && log >= 0
    ? log
    : 2;
}

export function formatScaled(
  value: string | null | undefined,
  scale: string | number | bigint,
): string {
  if (value === null || value === undefined) {
    return "--";
  }

  const divisor = scaleDivisor(scale);
  // Prices are always shown with 2 decimals, regardless of the
  // scale's precision (1e6 / 1e8 would otherwise give 6 / 8 places).
  const decimals = 2;
  const num = Number(value);

  if (!Number.isFinite(num)) {
    return "--";
  }

  return (num / divisor).toLocaleString(
    "en-US",
    {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    },
  );
}

export function formatScaledVolume(
  value: string | null | undefined,
  scale: string | number | bigint,
): string {
  if (value === null || value === undefined) {
    return "--";
  }

  const num =
    Number(value) / scaleDivisor(scale);

  if (!Number.isFinite(num)) {
    return "--";
  }

  if (num >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toFixed(2)}B`;
  }

  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(2)}M`;
  }

  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(2)}K`;
  }

  return num.toLocaleString("en-US", {
    maximumFractionDigits: 4,
  });
}

export function formatPercent(
  value: number | null | undefined,
): string {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "--";
  }

  const sign = value > 0 ? "+" : "";

  return `${sign}${value.toFixed(2)}%`;
}

/* --------------------------------------------------------------------------
 * Exact formatting of scaled integers.
 *
 * Engine amounts are integers multiplied by a scale (prices × 1e8). Converting
 * them to a JS number first loses precision above 2^53, so these helpers work
 * on bigint the whole way and only build the display string at the end.
 * -------------------------------------------------------------------------- */

const PLACEHOLDER = "--";

type ScaledInput = bigint | string | null | undefined;
type ScaleInput = bigint | string | number;

function toBigInt(value: ScaledInput | ScaleInput): bigint | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    return Number.isSafeInteger(value) ? BigInt(value) : null;
  }
  return /^-?\d+$/.test(value.trim()) ? BigInt(value.trim()) : null;
}

/** Divide and round half away from zero, so gains and losses round alike. */
function divRoundHalfAway(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const rounded = (n * 2n + d) / (d * 2n);
  return negative ? -rounded : rounded;
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Render an integer count of 10^-decimals units, e.g. 15050 at 2 → "150.50". */
function renderFixed(units: bigint, decimals: number): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const factor = 10n ** BigInt(decimals);
  const whole = groupThousands((abs / factor).toString());
  const fraction =
    decimals > 0 ? "." + (abs % factor).toString().padStart(decimals, "0") : "";
  return `${negative ? "-" : ""}${whole}${fraction}`;
}

function toDisplayUnits(
  value: ScaledInput,
  scale: ScaleInput,
  decimals: number,
): bigint | null {
  const raw = toBigInt(value);
  const divisor = toBigInt(scale);
  if (raw === null || divisor === null || divisor <= 0n) return null;
  return divRoundHalfAway(raw * 10n ** BigInt(decimals), divisor);
}

/**
 * Exact display of a scaled integer: `formatUnits(9841250000000n, 1e8, 2)` →
 * "98,412.50". Accepts the integer strings the API sends.
 */
export function formatUnits(
  value: ScaledInput,
  scale: ScaleInput,
  decimals = 2,
): string {
  const units = toDisplayUnits(value, scale, decimals);
  return units === null ? PLACEHOLDER : renderFixed(units, decimals);
}

/**
 * Like `formatUnits`, but always starts with "+" or "-" so profit and loss
 * never rely on colour alone. A value that rounds to zero shows "+0.00".
 */
export function formatSignedUnits(
  value: ScaledInput,
  scale: ScaleInput,
  decimals = 2,
): string {
  const units = toDisplayUnits(value, scale, decimals);
  if (units === null) return PLACEHOLDER;
  return units < 0n ? renderFixed(units, decimals) : `+${renderFixed(units, decimals)}`;
}

/** Signed display for values that are already decimals (e.g. client-side PnL). */
export function formatSignedNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return PLACEHOLDER;
  const text = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const roundsToZero = /^[0.,]+$/.test(text);
  return value < 0 && !roundsToZero ? `-${text}` : `+${text}`;
}

/** Signed percentage, e.g. "+1.40%" or "-2.31%". */
export function formatSignedPercent(value: number, decimals = 2): string {
  const signed = formatSignedNumber(value, decimals);
  return signed === PLACEHOLDER ? PLACEHOLDER : `${signed}%`;
}
