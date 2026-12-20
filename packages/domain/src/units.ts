/**
 * Integer units used by the engine. All money, prices and quantities are bigint.
 *
 * - Prices and money (collateral, margin, PnL, notional) are USD × PRICE_SCALE (1e8).
 *   The engine multiplies API prices and onramp credits by 1e8
 *   (apps/engine/events/createOrder.ts, apps/engine/events/rampUser.ts).
 * - Quantities are base units: coins × QTY_SCALE (1e8), so 1 base unit = 0.00000001 coin.
 *   The API sends a decimal coin string ("0.05") that `parseQty` converts exactly.
 *   Notional = price × qty / QTY_SCALE is therefore USD × PRICE_SCALE.
 *   QTY_SCALE is not `market.scale`: that is the fee scale (taxationScale) and the DB mark-price scale.
 * - Maintenance margin rate is per-mille: mmr / MMR_SCALE.
 * - Fee rate is rate / taxationScale, with taxationScale taken per market.
 */
export const PRICE_SCALE = 100_000_000n;
export const QTY_SCALE = 100_000_000n;
/** Decimal places a coin quantity may carry: log10(QTY_SCALE). */
export const QTY_DECIMALS = 8;
export const MMR_SCALE = 1000n;

export type Side = 'LONG' | 'SHORT';

/** +1 for a long, −1 for a short. */
export function sideSign(side: Side): 1n | -1n {
  return side === 'LONG' ? 1n : -1n;
}
