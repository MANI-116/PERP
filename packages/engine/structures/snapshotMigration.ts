import { QTY_SCALE } from '@repo/domain';

/**
 * Snapshot schema v1 → v2: the quantity unit changed from whole coins to base units
 * (coins × QTY_SCALE, 1e8), and positions gained a cost basis.
 *
 * v1 positions stored `avgPrice` and a whole-coin `qty`, so their notional was exactly
 * avgPrice × qty (USD × 1e8): that becomes `costBasis`. Every quantity field (position qty and
 * reservations, order qty/filled/originalOpeningQty/reservedClosedQty, price-level totalQty)
 * is multiplied by QTY_SCALE. Money and prices are unchanged. Liquidation prices (the keys of
 * the position index) are unchanged too: qty cancels in Lp, so v1's Lp is v2's Lp.
 *
 * Works on the raw nested JSON strings, before any schema parsing, and returns v2 coreData.
 */
export function migrateCoreDataV1toV2(coreData: string): string {
  const core = JSON.parse(coreData);
  const markets: string[] = JSON.parse(core.marketManagerSnapshot);
  core.marketManagerSnapshot = JSON.stringify(markets.map(migrateMarket));
  return JSON.stringify(core);
}

const scale = (v: string) => (BigInt(v) * QTY_SCALE).toString();

function migrateMarket(marketString: string): string {
  const m = JSON.parse(marketString);
  const levels = (list: { price: string; priceLevelSnapshot: string }[]) =>
    list.map((l) => ({ ...l, priceLevelSnapshot: migrateLevel(l.priceLevelSnapshot, migratePosition) }));
  m.longsSnapshot = levels(m.longsSnapshot);
  m.shortsSnapshot = levels(m.shortsSnapshot);

  const ob = JSON.parse(m.orderbookSnapshot);
  const orderLevels = (list: { price: string; levelSnapshotString: string }[]) =>
    list.map((l) => ({ ...l, levelSnapshotString: migrateLevel(l.levelSnapshotString, migrateOrder) }));
  ob.asks = orderLevels(ob.asks);
  ob.bids = orderLevels(ob.bids);
  m.orderbookSnapshot = JSON.stringify(ob);
  return JSON.stringify(m);
}

function migrateLevel(levelString: string, migrateNode: (node: string) => string): string {
  const level = JSON.parse(levelString);
  level.totalQty = scale(level.totalQty);
  const list = JSON.parse(level.listSnapshotString);
  list.snapshots = list.snapshots.map(migrateNode);
  level.listSnapshotString = JSON.stringify(list);
  return JSON.stringify(level);
}

function migratePosition(positionString: string): string {
  const p = JSON.parse(positionString);
  const { costBasis: _ignored, ...rest } = p;
  return JSON.stringify({
    ...rest,
    qty: scale(p.qty),
    costBasis: (BigInt(p.avgPrice) * BigInt(p.qty)).toString(),
    reservedQuantity: scale(p.reservedQuantity),
    reservedByOrderId: (p.reservedByOrderId as string[][]).map(([orderId, qty]) => [orderId, scale(qty!)]),
  });
}

function migrateOrder(orderString: string): string {
  const o = JSON.parse(orderString);
  return JSON.stringify({
    ...o,
    qty: scale(o.qty),
    filled: scale(o.filled),
    originalOpeningQty: scale(o.originalOpeningQty),
    reservedClosedQty: scale(o.reservedClosedQty),
  });
}
