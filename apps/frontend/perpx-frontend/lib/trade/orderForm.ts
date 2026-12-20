/**
 * The order card's typed values and how they change when the trader switches type, side or unit.
 * A limit price the trader typed (or picked from the book) is never overwritten; one the card filled in follows
 * the side (DESIGN.md, Order types). Switching Simple / Pro does not touch this state at all (U4).
 */
import { PRICE_SCALE, type Side } from '@repo/domain';

import { formatUnits } from '@/lib/format';
import { defaultLimitPrice, type OrderType } from './limitOrder';
import { convertQuantityText, type QuantityRules, type QuantityUnit } from './quantity';

export type OrderFormState = {
  side: Side;
  type: OrderType;
  qtyText: string;
  unit: QuantityUnit;
  limitText: string;
  /** True once the trader typed or picked the limit price, so the card never replaces it. */
  limitTyped: boolean;
  leverage: number;
};

export const INITIAL_ORDER_FORM: OrderFormState = {
  side: 'LONG',
  type: 'MARKET',
  qtyText: '1',
  unit: 'COIN',
  limitText: '',
  limitTyped: false,
  leverage: 5,
};

function defaultLimitText(side: Side, market: bigint | null): string {
  const price = defaultLimitPrice(side, market);
  return price === null ? '' : formatUnits(price, PRICE_SCALE, 0);
}

/**
 * Market or Limit. Choosing Limit fills a price just past the market, unless the trader typed one: then it stays.
 * A price the card filled in earlier is refreshed, because the market has moved since.
 */
export function chooseType(state: OrderFormState, type: OrderType, market: bigint | null): OrderFormState {
  const fill = type === 'LIMIT' && (!state.limitTyped || state.limitText.trim() === '');
  return {
    ...state,
    type,
    ...(fill ? { limitText: defaultLimitText(state.side, market), limitTyped: false } : {}),
  };
}

/** Long or Short. A price the card filled in moves to the new side of the market; a typed one stays. */
export function chooseSide(state: OrderFormState, side: Side, market: bigint | null): OrderFormState {
  if (state.limitTyped) return { ...state, side };
  return { ...state, side, limitText: state.type === 'LIMIT' ? defaultLimitText(side, market) : '' };
}

export function typeLimitPrice(state: OrderFormState, text: string): OrderFormState {
  return { ...state, limitText: text, limitTyped: true };
}

/** A click on an order-book level: Limit, at that price, kept as if typed. */
export function pickBookPrice(state: OrderFormState, text: string): OrderFormState {
  return { ...state, type: 'LIMIT', limitText: text, limitTyped: true };
}

/** Coin or USDC. The text is converted at `price` so the order stays the same (U7). */
export function chooseUnit(
  state: OrderFormState,
  unit: QuantityUnit,
  price: bigint | null,
  rules: QuantityRules,
): OrderFormState {
  if (unit === state.unit) return state;
  return { ...state, unit, qtyText: convertQuantityText({ text: state.qtyText, from: state.unit, to: unit, price, rules }) };
}
