/**
 * Sample positions for the crash simulator when there is no account (logged out, or the backend is asleep).
 * They must follow the engine's rules, so each is checked against the definitions rather than fixed numbers:
 * M1 (margin = E·q / leverage, rounded up), M2 (leverage within the market's cap), L1 (at Lp equity meets
 * maintenance margin) with R (a long's Lp rounds up, a short's down), L5 (solvent at open).
 */
import { describe, expect, it } from 'bun:test';
import { MMR_SCALE, maxLeverage, sideSign } from '@repo/domain';

import { QTY_SCALE } from '@/lib/portfolio/units';

import { simulatePosition } from './crash';
import { SAMPLE_MMR, sampleAccount, SAMPLE_SPECS } from './samples';

const account = sampleAccount();

/**
 * Equity and maintenance margin, both × QTY_SCALE × MMR_SCALE so the comparison is exact with fractional sizes:
 * equity = IM + s·(P − E)·q / QTY_SCALE, maintenance = m·P·q / QTY_SCALE.
 */
function equityVsMaintenance(p: (typeof account.positions)[number], price: bigint) {
  const equity = (p.initialMargin * QTY_SCALE + sideSign(p.side) * (price - p.entry) * p.qty) * MMR_SCALE;
  const maintenance = SAMPLE_MMR * price * p.qty;
  return { equity, maintenance };
}

describe('sample positions', () => {
  it('should be marked as samples so the screen can label them', () => {
    expect(account.sample).toBe(true);
    expect(account.positions.length).toBeGreaterThan(1);
    expect(account.positions.every((p) => p.id.startsWith('sample-'))).toBe(true);
  });

  it('should use fractional sizes, as real orders can', () => {
    expect(account.positions.some((p) => p.qty % QTY_SCALE !== 0n)).toBe(true);
  });

  it('should include both a long and a short', () => {
    expect(new Set(account.positions.map((p) => p.side))).toEqual(new Set(['LONG', 'SHORT']));
  });

  it('should keep every leverage within the cap the engine allows for the sample margin rate (M2)', () => {
    for (const spec of SAMPLE_SPECS) {
      expect(spec.leverage).toBeGreaterThanOrEqual(1n);
      expect(spec.leverage).toBeLessThanOrEqual(maxLeverage(SAMPLE_MMR));
    }
  });

  it('should take margin as order value over leverage, rounded up (M1)', () => {
    account.positions.forEach((p, i) => {
      const spec = SAMPLE_SPECS[i]!;
      // Notional × QTY_SCALE = E·q. ceil(notional / leverage): IM·lev covers the notional, one unit less would not.
      const notionalScaled = spec.entry * spec.qty;
      expect(p.initialMargin * spec.leverage * QTY_SCALE).toBeGreaterThanOrEqual(notionalScaled);
      expect((p.initialMargin - 1n) * spec.leverage * QTY_SCALE).toBeLessThan(notionalScaled);
    });
  });

  it('should be solvent at open (L5)', () => {
    for (const p of account.positions) {
      const { equity, maintenance } = equityVsMaintenance(p, p.entry);
      expect(equity).toBeGreaterThan(maintenance);
    }
  });

  it('should place each liquidation price at the last tick where equity still covers maintenance (L1, R)', () => {
    for (const p of account.positions) {
      const at = equityVsMaintenance(p, p.liquidationPrice);
      // One tick further into the loss: below Lp for a long, above it for a short.
      const beyond = equityVsMaintenance(p, p.liquidationPrice + (p.side === 'LONG' ? -1n : 1n));
      // A long's Lp rounds up and a short's down (towards the entry), so liquidation fires while equity still
      // covers maintenance, never after: at Lp equity ≥ maintenance, one tick beyond it is below.
      expect(at.equity).toBeGreaterThanOrEqual(at.maintenance);
      expect(beyond.equity).toBeLessThan(beyond.maintenance);
    }
  });

  it('should be liquidated by the simulator exactly at its own liquidation price (L6)', () => {
    for (const p of account.positions) {
      expect(simulatePosition({ ...p, mark: p.liquidationPrice }, 0n).liquidated).toBe(true);
    }
  });
});
