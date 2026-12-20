/**
 * Wallet rules: the test-funds amount sent to POST /onramp, the simulated withdrawal check, and how the wallet
 * balance splits. Engine units: money is USD × 1e8. The onramp takes whole USD and the engine multiplies by 1e8.
 */
import { describe, expect, it } from 'bun:test';

import { MAX_CREDIT, MIN_CREDIT, parseCredit } from './addFunds';
import { walletBalance } from './balance';
import { checkWithdrawal } from './withdrawal';

const USD = 100_000_000n;

describe('parseCredit', () => {
  it.each([
    ['1000', 1_000n],
    ['1,000', 1_000n],
    [' 50000 ', 50_000n],
    ['250.00', 250n],
    ['1', 1n],
    ['100,000', 100_000n],
  ])('should read %p as %p whole USD', (text, credit) => {
    expect(parseCredit(text)).toEqual({ ok: true, credit });
  });

  it('should ask for an amount when the field is empty', () => {
    expect(parseCredit('  ')).toEqual({ ok: false, problem: 'empty' });
  });

  it.each(['10.5', '0.01', '1,000.50'])('should reject %p because the onramp only takes whole USD', (text) => {
    expect(parseCredit(text)).toEqual({ ok: false, problem: 'not-whole' });
  });

  it.each(['abc', '-5', '1e3', '1,00', '12 34'])('should reject %p as not a number', (text) => {
    expect(parseCredit(text)).toEqual({ ok: false, problem: 'not-a-number' });
  });

  it('should reject zero', () => {
    expect(parseCredit('0')).toEqual({ ok: false, problem: 'too-small', limit: MIN_CREDIT });
  });

  it('should reject more than the per-add limit', () => {
    // 100,001 > 100,000.
    expect(parseCredit('100001')).toEqual({ ok: false, problem: 'too-large', limit: MAX_CREDIT });
  });
});

describe('checkWithdrawal', () => {
  const address = '0x' + 'ab'.repeat(20);
  const available = 1_500n * USD;

  it('should accept an amount up to the available balance', () => {
    // 1,500 ≤ 1,500.
    expect(checkWithdrawal({ address, amountText: '1,500', available })).toEqual({ ok: true, amount: 1_500n * USD });
  });

  it('should accept cents', () => {
    // 12.34 USD = 1,234,000,000 units.
    expect(checkWithdrawal({ address, amountText: '12.34', available })).toEqual({
      ok: true,
      amount: 1_234_000_000n,
    });
  });

  it('should refuse one unit more than is available', () => {
    // 1,500.00000001 > 1,500.
    expect(checkWithdrawal({ address, amountText: '1500.00000001', available })).toEqual({
      ok: false,
      problem: 'too-much',
      max: available,
    });
  });

  it('should ask for an address first', () => {
    expect(checkWithdrawal({ address: ' ', amountText: '5', available })).toEqual({ ok: false, problem: 'no-address' });
  });

  it.each(['0x123', 'ab'.repeat(21), '0x' + 'g'.repeat(40)])('should reject %p as an address', (bad) => {
    expect(checkWithdrawal({ address: bad, amountText: '5', available })).toEqual({
      ok: false,
      problem: 'bad-address',
    });
  });

  it.each(['', '0', 'abc', '-1'])('should ask for a positive amount instead of %p', (amountText) => {
    expect(checkWithdrawal({ address, amountText, available })).toEqual({ ok: false, problem: 'no-amount' });
  });
});

describe('walletBalance', () => {
  it('should add available, margin in positions and margin held for orders, with each share', () => {
    // 1,000 + 750 + 250 = 2,000. Shares: 1,000 / 2,000 = 50.00% = 5,000 bps; 750 → 3,750; 250 → 1,250.
    expect(walletBalance({ available: 1_000n * USD, inPositions: 750n * USD, inOrders: 250n * USD })).toEqual({
      total: 2_000n * USD,
      shares: { available: 5_000n, inPositions: 3_750n, inOrders: 1_250n },
    });
  });

  it('should round each share down', () => {
    // Thirds of 3 units: 1 / 3 = 33.33% → 3,333 bps each.
    expect(walletBalance({ available: 1n, inPositions: 1n, inOrders: 1n }).shares).toEqual({
      available: 3_333n,
      inPositions: 3_333n,
      inOrders: 3_333n,
    });
  });

  it('should give every share as zero for an empty wallet', () => {
    expect(walletBalance({ available: 0n, inPositions: 0n, inOrders: 0n })).toEqual({
      total: 0n,
      shares: { available: 0n, inPositions: 0n, inOrders: 0n },
    });
  });
});
