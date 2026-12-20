/**
 * The order card's quantity: typed in the coin or as a USDC order value, always sent to the API in coins.
 *
 * The engine's qty is an unscaled integer, so one base unit is one whole coin (docs/known-issues.md, item 2).
 * `quantityRules` is the only place that knows the minimum and step; change it there when per-market steps arrive.
 * Conversions round down, so an order is never bigger than what was typed (invariants U1, U7, R).
 */
import { PRICE_SCALE } from '@repo/domain';

import { formatUnits } from '@/lib/format';
import { parseScaled } from './parse';

export type QuantityRules = {
  /** Smallest quantity the engine accepts, in base units. */
  min: bigint;
  /** Quantities are whole multiples of this, in base units. */
  step: bigint;
};

export type QuantityUnit = 'COIN' | 'USDC';

const ENGINE_QUANTITY_RULES: QuantityRules = { min: 1n, step: 1n };
const CENT = PRICE_SCALE / 100n;

/** The engine's minimum and step. Today the same for every market: one whole coin. */
export function quantityRules(): QuantityRules {
  return ENGINE_QUANTITY_RULES;
}

function floorToStep(qty: bigint, rules: QuantityRules): bigint {
  return qty - (qty % rules.step);
}

/** Read a typed coin amount as base units, rounded down to the step. Null when it is not a number. */
export function parseQuantity(text: string, rules: QuantityRules): bigint | null {
  const scaled = parseScaled(text);
  if (scaled === null) return null;
  return floorToStep(scaled / PRICE_SCALE, rules);
}

/** How many coins an order value buys at `price`, rounded down to the step. */
export function quantityForValue(value: bigint, price: bigint, rules: QuantityRules): bigint {
  if (price <= 0n || value <= 0n) return 0n;
  return floorToStep(value / price, rules);
}

/** Order value = quantity × price, in engine money units. */
export function orderValue(qty: bigint, price: bigint): bigint {
  return qty * price;
}

/** The quantity in the field, whatever unit it is typed in. Null when nothing is typed. */
export function quantityFromText({
  text,
  unit,
  price,
  rules,
}: {
  text: string;
  unit: QuantityUnit;
  price: bigint | null;
  rules: QuantityRules;
}): bigint | null {
  if (unit === 'COIN') return parseQuantity(text, rules);
  const value = parseScaled(text);
  if (value === null) return null;
  return quantityForValue(value, price ?? 0n, rules);
}

/** A USDC value for the field, rounded up to the cent so it reads back as the same quantity (U7). */
function valueText(value: bigint): string {
  const cents = (value + CENT - 1n) / CENT;
  return formatUnits(cents * CENT, PRICE_SCALE, 2);
}

export function formatQuantity(qty: bigint): string {
  return formatUnits(qty, 1n, 0);
}

/** Rewrite the field's text in the other unit, keeping the order the same. */
export function convertQuantityText({
  text,
  from,
  to,
  price,
  rules,
}: {
  text: string;
  from: QuantityUnit;
  to: QuantityUnit;
  price: bigint | null;
  rules: QuantityRules;
}): string {
  if (from === to) return text;
  if (price === null || price <= 0n) return '';
  const qty = quantityFromText({ text, unit: from, price, rules });
  if (qty === null) return '';
  return to === 'USDC' ? valueText(orderValue(qty, price)) : formatQuantity(qty);
}
