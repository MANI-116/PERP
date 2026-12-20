/**
 * Sample positions for the crash simulator, used when there is no real account to show: the visitor is logged
 * out, has no open positions, or the backend is asleep (the Waking screen links here). They are illustrations,
 * not market data, and the screen must say so.
 *
 * Only the order inputs are written down. Margin and liquidation price come from @repo/domain, the same functions
 * the engine uses, so the samples behave exactly like real positions would. Checked in samples.test.ts.
 */
import { PRICE_SCALE, initialMargin, liquidationPrice, type Side } from '@repo/domain';

import type { CrashAccount, CrashPosition } from './crash';

/** Maintenance margin of the seeded markets (scripts/reset-prod-demo.ts: mmr 50‰ = 5%, so at most 10x). */
export const SAMPLE_MMR = 50n;

export type SampleSpec = {
  marketId: string;
  name: string;
  ticker: string;
  side: Side;
  qty: bigint;
  /** Entry price, engine units. The sample's mark starts at its entry. */
  entry: bigint;
  leverage: bigint;
};

const usd = (whole: number) => BigInt(whole) * PRICE_SCALE;

/** Round illustrative prices: one high-leverage long, one short, one low-leverage long. */
export const SAMPLE_SPECS: readonly SampleSpec[] = [
  { marketId: 'sample-btc', name: 'Bitcoin', ticker: 'BTC', side: 'LONG', qty: 1n, entry: usd(100_000), leverage: 10n },
  { marketId: 'sample-eth', name: 'Ethereum', ticker: 'ETH', side: 'SHORT', qty: 10n, entry: usd(4_000), leverage: 5n },
  { marketId: 'sample-sol', name: 'Solana', ticker: 'SOL', side: 'LONG', qty: 100n, entry: usd(200), leverage: 3n },
];

/** Cash beside the sample positions. */
export const SAMPLE_AVAILABLE = usd(10_000);

export function samplePosition(spec: SampleSpec): CrashPosition {
  const margin = initialMargin({ entry: spec.entry, qty: spec.qty, leverage: spec.leverage });
  return {
    id: `sample-${spec.ticker.toLowerCase()}`,
    marketId: spec.marketId,
    side: spec.side,
    qty: spec.qty,
    entry: spec.entry,
    initialMargin: margin,
    liquidationPrice: liquidationPrice({
      side: spec.side,
      entry: spec.entry,
      qty: spec.qty,
      initialMargin: margin,
      mmr: SAMPLE_MMR,
    }),
    mark: spec.entry,
  };
}

export function sampleAccount(): CrashAccount & { sample: true } {
  return { available: SAMPLE_AVAILABLE, locked: 0n, positions: SAMPLE_SPECS.map(samplePosition), sample: true };
}

/** Display names for the sample markets, keyed like real ones. */
export const SAMPLE_MARKETS: Record<string, { name: string; ticker: string }> = Object.fromEntries(
  SAMPLE_SPECS.map((spec) => [spec.marketId, { name: spec.name, ticker: spec.ticker }]),
);
