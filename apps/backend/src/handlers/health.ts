import type { Request, Response } from 'express';
import { prisma } from '../../lib/db.js';
import { responseManager } from '../../util.js';
import { createProbe, type Probe } from '../health.js';

/** Each endpoint answers within this, so the frontend's 1.5 s per-request timeout never fires first. */
export const HEALTH_TIMEOUT_MS = 1_200;

/**
 * An awake engine answer is reused for a second. Every waking browser polls every 2 s; with the cache and
 * the shared in-flight check, the engine stream sees at most one PING a second however many are waiting.
 */
export const ENGINE_AWAKE_CACHE_MS = 1_000;

/** Engine: a PING round trip over the Redis stream, answered from the engine's live loop. */
async function engineAnswersPing(): Promise<boolean> {
  const reply = (await responseManager.putRequest({ type: 'PING', payload: {} })) as
    | { event?: string; ok?: boolean }
    | null
    | undefined;
  return reply?.event === 'PING' && reply.ok === true;
}

/** Account: the database answers a trivial query. Sign-in, sign-up and every account read need it. */
async function databaseAnswers(): Promise<boolean> {
  await prisma.$queryRaw`SELECT 1`;
  return true;
}

function healthRoute(probe: Probe) {
  return async (_req: Request, res: Response) => {
    const awake = await probe();
    res
      .status(awake ? 200 : 503)
      .set('Cache-Control', 'no-store')
      .json({ status: awake ? 'awake' : 'sleeping' });
  };
}

/** Fresh probes per app, so each app (and each test) has its own cache. */
export function createHealthRoutes() {
  return {
    engine: healthRoute(
      createProbe(engineAnswersPing, { timeoutMs: HEALTH_TIMEOUT_MS, cacheMs: ENGINE_AWAKE_CACHE_MS }),
    ),
    account: healthRoute(createProbe(databaseAnswers, { timeoutMs: HEALTH_TIMEOUT_MS })),
  };
}
