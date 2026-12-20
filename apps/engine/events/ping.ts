import type { EngineResponse } from '@repo/types';

/**
 * Health round trip for GET /health/engine. It is answered from the engine loop, so an answer proves the
 * engine is consuming live events. It reads and changes nothing, and uses no event id ("" makes every
 * consumer skip its duplicate check), so replaying it after a restart is a no-op.
 */
export function ping(): Extract<EngineResponse, { event: 'PING' }> {
  return { event: 'PING', eventId: '', payload: { ok: true } };
}
