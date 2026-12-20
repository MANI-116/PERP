import { ceilDiv } from './math';
import { MMR_SCALE, QTY_SCALE } from './units';

/** Hard product cap on leverage, whatever the market's maintenance margin. */
export const LEVERAGE_CAP = 50n;
export const MIN_LEVERAGE = 1n;

/** M1: margin to open `qty` base units at `entry` with `leverage`: E·q / (QTY_SCALE·L), rounded up. */
export function initialMargin({ entry, qty, leverage }: { entry: bigint; qty: bigint; leverage: bigint }): bigint {
  if (leverage < MIN_LEVERAGE) throw new Error('initialMargin: leverage must be at least 1');
  return ceilDiv(entry * qty, QTY_SCALE * leverage);
}

/**
 * M2: the highest leverage a market allows, min(50, floor(1 / (2·m))).
 * Keeps initial margin at least twice maintenance margin at max leverage.
 * Returns 0n when maintenance is above 50%, meaning no leveraged trading.
 */
export function maxLeverage(mmr: bigint): bigint {
  if (mmr < 0n) throw new Error('maxLeverage: mmr must not be negative');
  if (mmr === 0n) return LEVERAGE_CAP;
  const byMargin = MMR_SCALE / (2n * mmr);
  return byMargin < LEVERAGE_CAP ? byMargin : LEVERAGE_CAP;
}

/** L5: a position opened with this margin is not liquidatable at birth (IM > m·E·q / QTY_SCALE). */
export function isSolventAtOpen({
  entry,
  qty,
  initialMargin: im,
  mmr,
}: {
  entry: bigint;
  qty: bigint;
  initialMargin: bigint;
  mmr: bigint;
}): boolean {
  return im * MMR_SCALE * QTY_SCALE > mmr * entry * qty;
}
