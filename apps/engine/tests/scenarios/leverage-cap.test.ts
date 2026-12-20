/**
 * B3 / M2 / L5: the engine is the authority on leverage.
 * Accepted leverage is 1 ≤ L ≤ maxLeverage(mmr) = min(50, floor(1 / (2·m))).
 */
import { describe, expect, it } from 'bun:test';
import { Engine, MarketManager, User, UserManager } from '@repo/engine-package';
import { aMarket, anOrder, coins, mmrPct, usd } from '../support';

function exchangeWithMmr(mmr: bigint) {
  Engine.reset();
  UserManager.reset();
  MarketManager.reset();
  const users = UserManager.create();
  const markets = MarketManager.create();
  const engine = Engine.create();
  users.addUser(new User('trader'));
  users.rampUser('trader', usd('1000000'));
  markets.addMarket(aMarket().withId('m').withMmr(mmr).withMarkPrice(usd('100')).build());
  return engine;
}

function limitLong(engine: Engine, leverage: bigint) {
  return engine.placeOrder(
    anOrder().by('trader').on('m').long().limit(usd('100')).qty(coins('1')).leverage(leverage).build(),
  ) as { event: string; payload: { error?: string } };
}

describe('Leverage cap', () => {
  it.each([
    // mmr, leverage, accepted?
    [mmrPct('5'), 10n, true], // 5% → max 10x
    [mmrPct('5'), 11n, false],
    [mmrPct('5'), 20n, false], // 5% margin = 5% maintenance: liquidatable at open
    [mmrPct('0.5'), 50n, true], // 0.5% → max 50x (product cap)
    [mmrPct('0.5'), 51n, false],
    [mmrPct('2'), 25n, true], // 2% → 25x
    [mmrPct('2'), 26n, false],
    [mmrPct('0.5'), 1n, true],
  ])('mmr %p per-mille, %px → accepted %p', (mmr, leverage, accepted) => {
    const res = limitLong(exchangeWithMmr(mmr), leverage);
    expect(res.event === 'ORDER_ACCEPTED').toBe(accepted);
    if (!accepted) expect(res.payload.error).toContain('leverage');
  });

  it('should reject leverage below 1', () => {
    expect(limitLong(exchangeWithMmr(mmrPct('0.5')), 0n).event).toBe('ORDER_REJECTED');
  });

  it('should lock no margin for a rejected order', () => {
    const engine = exchangeWithMmr(mmrPct('5'));
    limitLong(engine, 11n);
    const equity = UserManager.create().getUserEquity('trader') as { data: { available: string; locked: string } };
    expect(BigInt(equity.data.locked)).toBe(0n);
    expect(BigInt(equity.data.available)).toBe(usd('1000000'));
  });

  it('should accept no leveraged order on a market whose maintenance exceeds 50%', () => {
    expect(limitLong(exchangeWithMmr(mmrPct('60')), 1n).event).toBe('ORDER_REJECTED');
  });

  it('should also cap market orders', () => {
    const engine = exchangeWithMmr(mmrPct('5'));
    UserManager.create().addUser(new User('maker'));
    UserManager.create().rampUser('maker', usd('1000000'));
    engine.placeOrder(anOrder().by('maker').on('m').short().limit(usd('100')).qty(coins('5')).leverage(5n).build());
    const res = engine.placeOrder(anOrder().by('trader').on('m').long().market().qty(coins('1')).leverage(11n).build());
    expect(res.event).toBe('ORDER_REJECTED');
  });
});
