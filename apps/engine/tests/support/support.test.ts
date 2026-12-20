import { describe, expect, it } from 'bun:test';
import { aPosition, coins, toEnginePosition, usd } from './index';

describe('toEnginePosition', () => {
  it('should carry builder data into an engine Position unchanged', () => {
    const data = aPosition().short().entry(usd('250')).qty(coins('4')).leverage(5n).build();
    const position = toEnginePosition(data, 'alice');

    expect(position.userId).toBe('alice');
    expect(position.side).toBe('SHORT');
    expect(position.avgPrice).toBe(usd('250'));
    expect(position.qty).toBe(400_000_000n); // 4 coins in base units
    // 250 × 4 / 5 = 200 USD
    expect(position.initialMargin).toBe(usd('200'));
  });
});
