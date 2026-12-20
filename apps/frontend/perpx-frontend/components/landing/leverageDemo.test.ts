import { describe, expect, it } from 'bun:test';

import { leverageDemo, leverageRange } from './leverageDemo';

const usd = (whole: number) => BigInt(whole) * 100_000_000n;

describe('leverageDemo', () => {
  it('should put a 10x long at 100,000 with 0.5% maintenance at 90,452.27', () => {
    // IM = 100,000 / 10 = 10,000. Lp = (100,000 - 10,000) / (1 - 0.005) = 90,000 / 0.995 = 90,452.2613...
    // A long rounds up, so 90,452.26130654 in 1e8 units.
    const { liquidationPrice, dropPct } = leverageDemo({ entry: usd(100_000), leverage: 10, mmr: 5n });

    expect(liquidationPrice).toBe(9_045_226_130_654n);
    // (100,000 - 90,452.26) / 100,000 = 9.5477%
    expect(dropPct).toBeCloseTo(9.5477, 3);
  });

  it('should move the liquidation price closer as leverage rises', () => {
    const at5 = leverageDemo({ entry: usd(100_000), leverage: 5, mmr: 5n });
    const at20 = leverageDemo({ entry: usd(100_000), leverage: 20, mmr: 5n });

    // 5x: 80,000 / 0.995 = 80,402.01, a 19.6% drop. 20x: 95,000 / 0.995 = 95,477.39, a 4.52% drop.
    expect(at5.dropPct).toBeCloseTo(19.598, 2);
    expect(at20.dropPct).toBeCloseTo(4.5226, 3);
  });

  it('should use the market maintenance margin: 5% at 8x', () => {
    // IM = 12,500 per 100,000. Lp = 87,500 / 0.95 = 92,105.26, a 7.89% drop.
    expect(leverageDemo({ entry: usd(100_000), leverage: 8, mmr: 50n }).dropPct).toBeCloseTo(7.8947, 3);
  });
});

describe('leverageRange', () => {
  it('should run from 2x to the market cap, min(50, 1 / (2 * mmr))', () => {
    expect(leverageRange(5n)).toEqual({ min: 2, max: 50 });
    expect(leverageRange(50n)).toEqual({ min: 2, max: 10 });
  });
});
