/**
 * Integer units used by the engine. All money and prices are bigint.
 *
 * - Prices and money (collateral, margin, PnL, notional) are USD × PRICE_SCALE.
 *   The engine multiplies API prices and onramp credits by 1e8
 *   (apps/engine/engineManager.ts CREATE_ORDER, apps/engine/events/rampUser.ts).
 * - Quantity is an unscaled integer number of base units.
 *   Notional = price × qty is therefore also USD × PRICE_SCALE.
 * - Maintenance margin rate is per-mille: mmr / MMR_SCALE.
 * - Fee rate is rate / taxationScale, with taxationScale taken per market.
 */
export const PRICE_SCALE = 100_000_000n;
export const MMR_SCALE = 1000n;

export type Side = 'LONG' | 'SHORT';

/** +1 for a long, −1 for a short. */
export function sideSign(side: Side): 1n | -1n {
  return side === 'LONG' ? 1n : -1n;
}
