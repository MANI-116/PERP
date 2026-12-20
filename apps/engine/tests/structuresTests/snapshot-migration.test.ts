/**
 * S1 across the unit change: a schemaVersion 1 snapshot holds whole-coin quantities and no cost
 * basis. Recovery converts it to base units (× QTY_SCALE) so a running exchange keeps every open
 * position and resting order with the same economic meaning.
 *
 * The fixture is written by hand in the v1 shape: alice is long 2 BTC at 100 USD with 20 USD
 * margin (10x) and reserves 1 BTC for a close order; bob rests an ask of 3 BTC at 110.
 */
import { describe, expect, it } from 'bun:test';
import crypto from 'crypto';
import { Engine, MarketManager, UserManager } from '@repo/engine-package';
import { coins, usd } from '../support';

const json = (v: unknown) => JSON.stringify(v);
const level = (totalQty: string, nodes: string[]) =>
  json({ totalQty, length: String(nodes.length), listSnapshotString: json({ snapshots: nodes }) });

// Long 2 @ 100, IM 20, m 0.5%: Lp = (200 − 20) / (2 × 0.995) = 90.452261306… → ceil 9_045_226_131
const LP = '9045226131';
const positionV1 = json({
  userId: 'alice',
  qty: '2',
  side: 'LONG',
  id: 'pos-alice',
  state: 'OPEN',
  initialMargin: usd('20').toString(),
  avgPrice: usd('100').toString(),
  markPrice: usd('100').toString(),
  mmr: '5',
  reservedQuantity: '1',
  reservedByOrderId: [['close-1', '1']],
});
const orderV1 = (orderId: string, userId: string, side: string, qty: string, price: bigint) =>
  json({
    orderId,
    userId,
    assetId: 'btc',
    qty,
    side,
    price: price.toString(),
    leverage: '10',
    type: 'LIMIT',
    status: 'OPEN',
    filled: '0',
    initialMargin: '0',
    originalOpeningQty: '0',
    reservedClosedQty: orderId === 'close-1' ? '1' : '0',
  });

const marketV1 = json({
  symbol: 'btc',
  marketId: 'btc',
  markPrice: usd('100').toString(),
  mmr: '5',
  takerRate: '0',
  makerRate: '0',
  taxationScale: '10000',
  longsSnapshot: [{ price: LP, priceLevelSnapshot: level('2', [positionV1]) }],
  longsTreeSnapshot: [LP],
  shortsSnapshot: [],
  shortsTreeSnapshot: [],
  orderbookSnapshot: json({
    asks: [
      { price: usd('110').toString(), levelSnapshotString: level('3', [orderV1('ask-1', 'bob', 'SHORT', '3', usd('110'))]) },
      { price: usd('130').toString(), levelSnapshotString: level('1', [orderV1('close-1', 'alice', 'SHORT', '1', usd('130'))]) },
    ],
    bids: [],
    askTree: [usd('130').toString(), usd('110').toString()],
    bidTree: [],
    updateId: 3,
  }),
});

const userV1 = (userId: string, available: bigint, locked: bigint, positions: string[][], locks: string[][]) =>
  json({ userId, available: available.toString(), locked: locked.toString(), positions, ordersLockAmount: locks });

function snapshotV1() {
  const coreData = json({
    userManagerSnapshot: json([
      userV1('alice', usd('980'), 0n, [['btc', 'pos-alice']], []),
      userV1('bob', usd('967'), usd('33'), [], [['ask-1', usd('33').toString()]]),
    ]),
    marketManagerSnapshot: json([marketV1]),
    lastEventId: '7',
    liquidationCounters: {},
    exchangeMarketBalance: '100000000',
  });
  return json({ schemaVersion: 1, checksum: crypto.createHash('sha256').update(coreData).digest('hex'), coreData });
}

function restore() {
  Engine.reset();
  UserManager.reset();
  MarketManager.reset();
  const engine = Engine.createFromSnapshot(snapshotV1());
  expect(engine).not.toBeNull();
  return { engine: engine!, market: MarketManager.create().getMarket('btc')!, users: UserManager.create() };
}

describe('Snapshot v1 (whole coins) → v2 (base units)', () => {
  it('should be at schema version 2 now', () => {
    expect(Engine.SNAPSHOT_VERSION).toBe(2);
  });

  it('should convert a position: 2 BTC → 2e8 base units, cost basis 2 × 100 = 200 USD', () => {
    const { market } = restore();
    const p = market.positionsRef.get('pos-alice')!.value;
    expect(p.qty).toBe(coins('2'));
    expect(p.costBasis).toBe(usd('200'));
    expect(p.avgPrice).toBe(usd('100'));
    expect(p.initialMargin).toBe(usd('20'));
  });

  it('should keep the liquidation price (qty cancels, so the v1 Lp is still right)', () => {
    const { market } = restore();
    expect(market.positionsRef.get('pos-alice')!.value.liquidationPrice).toBe(BigInt(LP));
    expect(market.longs.get(BigInt(LP))?.totalQty).toBe(coins('2'));
  });

  it('should convert close reservations to base units', () => {
    const { market } = restore();
    const p = market.positionsRef.get('pos-alice')!.value;
    expect(p.reservedQuantity).toBe(coins('1'));
    expect(p.reservedFor('close-1')).toBe(coins('1'));
  });

  it('should convert resting orders and depth to base units', () => {
    const { market } = restore();
    expect(market.orderbook.asks.get(usd('110'))?.totalQty).toBe(coins('3'));
    expect(market.orderbook.asks.get(usd('130'))?.totalQty).toBe(coins('1'));
  });

  it('should leave money untouched', () => {
    restore();
    const eq = UserManager.create().getUserEquity('bob') as { data: { available: string; locked: string } };
    expect(eq.data).toMatchObject({ available: usd('967').toString(), locked: usd('33').toString() });
  });

  it('should write a v2 snapshot that recovers identically', () => {
    const { engine } = restore();
    const v2 = engine.getSnapshot();
    expect(JSON.parse(v2).schemaVersion).toBe(2);
    Engine.reset();
    UserManager.reset();
    MarketManager.reset();
    expect(Engine.createFromSnapshot(v2)!.getSnapshot()).toBe(v2);
  });

  it('should still reject a v1 snapshot with a bad checksum', () => {
    const bad = JSON.parse(snapshotV1());
    bad.checksum = 'x';
    Engine.reset();
    expect(Engine.createFromSnapshot(JSON.stringify(bad))).toBeNull();
  });
});
