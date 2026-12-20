/**
 * The amount of test funds to add. POST /onramp takes `credit` as a string of whole USD (`/^\d+$/`), and the
 * engine multiplies it by 1e8 (apps/engine/events/rampUser.ts).
 *
 * Limits:
 * - At least 1 USD: the onramp would accept 0, but adding nothing is a mistake, not a request.
 * - At most 100,000 USD per add. The backend sets no cap, but the screens turn engine amounts into JS numbers for
 *   charts and bars, which stay exact to the cent only below 2^53 / 1e8 ≈ 90 million USD. 100,000 a click (twice
 *   the largest preset) keeps a test account far from that while still letting anyone fund a large trade.
 */
export const MIN_CREDIT = 1n;
export const MAX_CREDIT = 100_000n;

/** Amounts offered as one-click choices. */
export const CREDIT_PRESETS: readonly bigint[] = [1_000n, 10_000n, 50_000n];

export type CreditResult =
  | { ok: true; credit: bigint }
  | { ok: false; problem: 'empty' | 'not-a-number' | 'not-whole' }
  | { ok: false; problem: 'too-small' | 'too-large'; limit: bigint };

const NUMBER = /^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/;

/** Read a typed amount ("1,000") as whole USD for the onramp. */
export function parseCredit(text: string): CreditResult {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, problem: 'empty' };
  if (!NUMBER.test(trimmed)) return { ok: false, problem: 'not-a-number' };

  const [whole = '', fraction = ''] = trimmed.replace(/,/g, '').split('.');
  if (/[1-9]/.test(fraction)) return { ok: false, problem: 'not-whole' };

  const credit = BigInt(whole);
  if (credit < MIN_CREDIT) return { ok: false, problem: 'too-small', limit: MIN_CREDIT };
  if (credit > MAX_CREDIT) return { ok: false, problem: 'too-large', limit: MAX_CREDIT };
  return { ok: true, credit };
}
