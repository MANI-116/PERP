/**
 * Health round trip. The backend's GET /health/engine sends PING on the engine stream and waits for the
 * answer, so an answer proves the engine loop is live-consuming. PING must never touch engine state:
 * it is replayed after a restart like every other stream event, and a replayed PING must change nothing.
 */
import { describe, expect, it } from 'bun:test';
import { Engine, MarketManager, User, UserManager } from '@repo/engine-package';
import { ping } from '../../events/ping';
import { aMarket, usd } from '../support';

function exchange() {
  Engine.reset();
  UserManager.reset();
  MarketManager.reset();
  const users = UserManager.create();
  const markets = MarketManager.create();
  const engine = Engine.create();
  users.addUser(new User('alice'));
  users.rampUser('alice', usd('1000'));
  markets.addMarket(aMarket().withId('m').withMarkPrice(usd('100')).build());
  return { engine };
}

describe('PING', () => {
  it('should answer with a PING event that says ok', () => {
    exchange();

    const answer = ping();

    expect(answer.event).toBe('PING');
    expect(answer.payload).toEqual({ ok: true });
  });

  it('should not use an event id, so consumers never treat it as a state change', () => {
    const { engine } = exchange();
    const before = engine.getLastEventId();

    const answer = ping();

    // An empty id skips the consumers' duplicate check, and the engine counter stays where it was.
    expect(answer.eventId).toBe('');
    expect(engine.getLastEventId()).toBe(before);
  });

  it('should leave the engine snapshot unchanged, so replaying a PING after a restart is a no-op', () => {
    const { engine } = exchange();
    const before = engine.getSnapshot();

    ping();
    ping();

    expect(engine.getSnapshot()).toBe(before);
  });
});
