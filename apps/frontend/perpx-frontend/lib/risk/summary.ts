/** Plain-language result of a simulated crash, for the status line on Risk. */
import { ENGINE_PRICE_SCALE, formatUnits } from '@/lib/format';

/** "A", "A and B", "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export type SummaryInput = {
  /** How many positions were moved. */
  positions: number;
  /** Names of the liquidated positions' markets. */
  liquidated: readonly string[];
  /** Loss beyond the liquidated positions' margin, engine units. */
  shortfall: bigint;
};

export function crashSummary({ positions, liquidated, shortfall }: SummaryInput): string {
  if (positions === 0) return 'There are no open positions to move.';
  if (liquidated.length === 0) {
    return positions === 1 ? 'Your position survives.' : `All ${positions} positions survive.`;
  }

  const one = liquidated.length === 1;
  const head = `${joinNames(liquidated)} ${one ? 'is' : 'are'} liquidated.`;
  if (shortfall <= 0n) {
    return `${head} ${one ? 'Its margin covers' : 'Their margin covers'} the loss, so nobody else pays.`;
  }
  const amount = formatUnits(shortfall, ENGINE_PRICE_SCALE, 2);
  return `${head} The loss goes ${amount} USDC past ${one ? 'its' : 'their'} margin, and there is no insurance fund yet to cover it.`;
}
