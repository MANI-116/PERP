import { initialMargin, liquidationPrice, maxLeverage } from '@repo/domain';

/**
 * The landing page's leverage slider: where a long opened now at `entry` would be liquidated, using the same
 * domain functions as the engine. Price-only, so the size does not matter: one unit is used.
 */
export function leverageDemo({ entry, leverage, mmr }: { entry: bigint; leverage: number; mmr: bigint }) {
  const qty = 1n;
  const im = initialMargin({ entry, qty, leverage: BigInt(leverage) });
  const lp = liquidationPrice({ side: 'LONG', entry, qty, initialMargin: im, mmr });
  return { liquidationPrice: lp, dropPct: (Number(entry - lp) / Number(entry)) * 100 };
}

/** Slider bounds: 2x up to what the market allows. */
export function leverageRange(mmr: bigint): { min: number; max: number } {
  return { min: 2, max: Number(maxLeverage(mmr)) };
}
