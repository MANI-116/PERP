/**
 * The order card's quantity: typed in the coin or as a USDC order value, sent to the API as an exact coin string.
 *
 * Internally a quantity is base units, QTY_SCALE per coin. `quantityStep` is the only place that knows the step
 * (and so the minimum); change it there when the engine publishes per-market steps.
 * Every conversion rounds down, so an order is never bigger than what was typed (invariants U1, U7, R).
 */
import { PRICE_SCALE } from '@repo/domain';

import { formatUnits } from '@/lib/format';
import { parseRoundedDown } from './parse';
import { notionalOf, QTY_SCALE } from './units';

export type QuantityUnit = 'COIN' | 'USDC';

const QTY_DECIMALS = 8;
const CENT = PRICE_SCALE / 100n;

/** Smallest quantity step, in base units. Today one base unit (0.00000001 coin) for every market. */
export function quantityStep(): bigint {
  return 1n;
}

function floorToStep(qty: bigint, step: bigint): bigint {
  return qty - (qty % step);
}

/** Read a typed coin amount as base units, rounded down to the step. Null when it is not a number. */
export function parseQuantity(text: string, step: bigint): bigint | null {
  // QTY_SCALE is 1e8, the same 8 decimals the parser reads, so the parsed integer is already base units.
  const qty = parseRoundedDown(text);
  return qty === null ? null : floorToStep(qty, step);
}

/** How much an order value buys at `price`, in base units rounded down to the step. */
export function quantityForValue(value: bigint, price: bigint, step: bigint): bigint {
  if (price <= 0n || value <= 0n) return 0n;
  return floorToStep((value * QTY_SCALE) / price, step);
}

/** Order value = quantity × price, in engine money units. */
export function orderValue(qty: bigint, price: bigint): bigint {
  return notionalOf(price, qty);
}

function coinDecimal(qty: bigint): { whole: bigint; fraction: string } {
  return {
    whole: qty / QTY_SCALE,
    fraction: (qty % QTY_SCALE).toString().padStart(QTY_DECIMALS, '0').replace(/0+$/, ''),
  };
}

/** A quantity for people: grouped, with trailing zeros trimmed ("1,500", "0.05"). */
export function formatQuantity(qty: bigint): string {
  const { whole, fraction } = coinDecimal(qty);
  const grouped = formatUnits(whole, 1n, 0);
  return fraction ? `${grouped}.${fraction}` : grouped;
}

/** A quantity for the API: the exact coin decimal, no grouping ("1500", "0.05"). */
export function quantityToApi(qty: bigint): string {
  const { whole, fraction } = coinDecimal(qty);
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

/** The quantity in the field, whatever unit it is typed in. Null when nothing is typed. */
export function quantityFromText({
  text,
  unit,
  price,
  step,
}: {
  text: string;
  unit: QuantityUnit;
  price: bigint | null;
  step: bigint;
}): bigint | null {
  if (unit === 'COIN') return parseQuantity(text, step);
  const value = parseRoundedDown(text);
  if (value === null) return null;
  return quantityForValue(value, price ?? 0n, step);
}

/** A USDC value for the field, rounded down to the cent so the order it reads back as never grows. */
function valueText(value: bigint): string {
  return formatUnits((value / CENT) * CENT, PRICE_SCALE, 2);
}

/** Rewrite the field's text in the other unit, keeping the order the same (to the cent when going to USDC). */
export function convertQuantityText({
  text,
  from,
  to,
  price,
  step,
}: {
  text: string;
  from: QuantityUnit;
  to: QuantityUnit;
  price: bigint | null;
  step: bigint;
}): string {
  if (from === to) return text;
  if (price === null || price <= 0n) return '';
  const qty = quantityFromText({ text, unit: from, price, step });
  if (qty === null) return '';
  return to === 'USDC' ? valueText(orderValue(qty, price)) : quantityToApi(qty);
}
