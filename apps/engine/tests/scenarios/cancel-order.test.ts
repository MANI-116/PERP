/**
 * O1: only the owner can cancel an order.
 * O4: cancelling releases exactly what the order held (margin or close reservation).
 * O5: an unknown order is an error result, never a throw (a throw poisons replay on restart).
 */
import { describe, expect, it } from 'bun:test';
import { Engine, MarketManager, User, UserManager } from '@repo/engine-package';
import { deleteOrder } from '../../events/deleteOrder';
import { aMarket, anOrder, coins, usd } from '../support';

const START = usd('10000');

function exchange() {
  Engine.reset();
  UserManager.reset();
  MarketManager.reset();
  const users = UserManager.create();
  const markets = MarketManager.create();
  const engine = Engine.create();
  for (const id of ['alice', 'mallory', 'bob']) {
    users.addUser(new User(id));
    users.rampUser(id, START);
  }
  markets.addMarket(aMarket().withId('m').withMarkPrice(usd('100')).build());
  return { engine, users, markets };
}

function balance(users: UserManager, userId: string) {
  const res = users.getUserEquity(userId) as { data: { available: string; locked: string } };
  return { available: BigInt(res.data.available), locked: BigInt(res.data.locked) };
}

function restingBid(engine: Engine, orderId: string, userId = 'alice') {
  const res = engine.placeOrder(
    anOrder().id(orderId).by(userId).on('m').long().limit(usd('90')).qty(coins('2')).leverage(10n).build(),
  );
  expect(res.event).toBe('ORDER_ACCEPTED');
}

describe('Cancel order ownership (O1)', () => {
  it('should let the owner cancel and release all locked margin (O4)', () => {
    const { engine, users, markets } = exchange();
    restingBid(engine, 'o1');
    expect(balance(users, 'alice').locked).toBeGreaterThan(0n);

    const res = deleteOrder({ orderId: 'o1', marketId: 'm', userId: 'alice' });

    expect(res.success).toBe(true);
    expect(markets.getMarket('m')!.orderbook.bids.get(usd('90'))).toBeUndefined();
    expect(balance(users, 'alice')).toEqual({ available: START, locked: 0n });
  });

  it('should refuse a cancel from someone else and leave the order and margin untouched', () => {
    const { engine, users, markets } = exchange();
    restingBid(engine, 'o1');
    const before = balance(users, 'alice');

    const res = deleteOrder({ orderId: 'o1', marketId: 'm', userId: 'mallory' });

    expect(res.success).toBe(false);
    expect(res.error).toContain('not the owner');
    expect(markets.getMarket('m')!.orderbook.bids.get(usd('90'))?.totalQty).toBe(coins('2'));
    expect(balance(users, 'alice')).toEqual(before);
  });
});

describe('Cancel unknown order (O5)', () => {
  it('should return an error result for an unknown order id instead of throwing', () => {
    exchange();
    const res = deleteOrder({ orderId: 'does-not-exist', marketId: 'm', userId: 'alice' });
    expect(res.success).toBe(false);
  });

  it('should return an error result for an unknown market', () => {
    exchange();
    expect(deleteOrder({ orderId: 'o1', marketId: 'nope', userId: 'alice' }).success).toBe(false);
  });
});

describe('Cancel a close order (O4)', () => {
  it('should release the close quantity it reserved', () => {
    const { engine, users } = exchange();
    // Alice goes long 2 by lifting Bob's ask at 100.
    engine.placeOrder(anOrder().id('ask').by('bob').on('m').short().limit(usd('100')).qty(coins('2')).leverage(10n).build());
    engine.placeOrder(anOrder().id('buy').by('alice').on('m').long().limit(usd('100')).qty(coins('2')).leverage(10n).build());
    // Alice rests a close order (opposite side) above the market: it reserves 2 of her 2.
    engine.placeOrder(
      anOrder().id('close').by('alice').on('m').short().limit(usd('120')).qty(coins('2')).leverage(10n).build(),
    );
    const reserved = () => {
      const p = users.getPosition('alice', 'm') as { success: boolean; positionId: string };
      return MarketManager.create()
        .getMarket('m')!
        .getData(p.positionId, { keys: ['reservedQuantity'] }) as {
        data: { reservedQuantity: bigint };
      };
    };
    expect(reserved().data.reservedQuantity).toBe(coins('2'));

    expect(deleteOrder({ orderId: 'close', marketId: 'm', userId: 'alice' }).success).toBe(true);

    expect(reserved().data.reservedQuantity).toBe(0n);
  });
});
