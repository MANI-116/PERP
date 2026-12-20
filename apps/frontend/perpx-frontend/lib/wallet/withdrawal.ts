/**
 * Simulated withdrawal. Test USDC cannot leave the exchange, so this only checks whether a withdrawal would be
 * accepted. It is pure: it moves no money and calls no endpoint, and the screen must say that nothing was sent.
 */
import { parseUsd } from '@/lib/trade/orderPreview';

export type WithdrawalInput = {
  address: string;
  /** Typed amount in USD, e.g. "1,250.50". */
  amountText: string;
  /** Available balance, engine units (USD × 1e8). */
  available: bigint;
};

export type WithdrawalCheck =
  | { ok: true; amount: bigint }
  | { ok: false; problem: 'no-address' | 'bad-address' | 'no-amount' }
  | { ok: false; problem: 'too-much'; max: bigint };

/** An EVM-style address: 0x and 40 hex digits. */
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function checkWithdrawal({ address, amountText, available }: WithdrawalInput): WithdrawalCheck {
  const to = address.trim();
  if (to === '') return { ok: false, problem: 'no-address' };
  if (!ADDRESS.test(to)) return { ok: false, problem: 'bad-address' };

  const amount = parseUsd(amountText);
  if (amount === null || amount <= 0n) return { ok: false, problem: 'no-amount' };
  if (amount > available) return { ok: false, problem: 'too-much', max: available };
  return { ok: true, amount };
}
