/**
 * S1: snapshot → recover must reproduce a position exactly, including the
 * close quantities reserved by resting opposite orders. Losing a reservation
 * on restart would let a user over-close (flip) a position.
 */
import { describe, expect, it } from 'bun:test';
import { Position } from '@repo/engine-package';
import { aPosition, coins, toEnginePosition, usd } from '../support';

function withReservations() {
  // Long 10 @ 100 USD, 10x → margin 100 USD.
  const position = toEnginePosition(aPosition().long().entry(usd('100')).qty(coins('10')).leverage(10n).build());
  expect(position.reserveClosedQty('close-a', coins('3')).success).toBe(true);
  expect(position.reserveClosedQty('close-b', coins('4')).success).toBe(true);
  return position;
}

describe('Position snapshot recovery (S1)', () => {
  it('should recover a position that has close reservations', () => {
    const recovered = Position.createFromSnapshot(withReservations().giveSnapshot());
    expect(recovered).not.toBeNull();
  });

  it('should keep the total reserved quantity after recovery', () => {
    const recovered = Position.createFromSnapshot(withReservations().giveSnapshot())!;
    expect(recovered.reservedQuantity).toBe(coins('7')); // 3 + 4 coins
  });

  it("should keep each order's reservation so a cancel releases exactly its own quantity", () => {
    const recovered = Position.createFromSnapshot(withReservations().giveSnapshot())!;
    recovered.releaseReservedCloseQty('close-a');
    expect(recovered.reservedQuantity).toBe(coins('4')); // only close-b remains
  });

  it('should refuse to over-reserve after recovery', () => {
    const recovered = Position.createFromSnapshot(withReservations().giveSnapshot())!;
    // 10 held, 7 reserved → only 3 left to reserve.
    expect(recovered.reserveClosedQty('close-c', coins('4')).success).toBe(false);
    expect(recovered.reserveClosedQty('close-c', coins('3')).success).toBe(true);
  });

  it('should produce an identical snapshot after a round trip', () => {
    const snapshot = withReservations().giveSnapshot();
    expect(Position.createFromSnapshot(snapshot)!.giveSnapshot()).toBe(snapshot);
  });
});
