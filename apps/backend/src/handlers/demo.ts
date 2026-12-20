import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { prisma } from '../../lib/db.js';
import { responseManager } from '../../util.js';
import { config } from '../../config.js';
import { createRateLimiter } from '../rateLimit.js';
import { sessionCookieOptions } from '../session.js';

/** Test USDC on a new test account, in whole USD (RAMP_USER scales it by 1e8). */
export const DEMO_CREDIT_USDC = 25_000n;

const DEMO_NAME = 'Test trader';

/** Per client: five test accounts in ten minutes is plenty for a person, and stops a script. */
const PER_CLIENT = { limit: 5, windowMs: 10 * 60_000 };
/** Across everyone: a backstop if the client address is spoofed or many clients join in. */
const OVERALL = { limit: 200, windowMs: 60 * 60_000 };

type EngineReply = { success?: boolean; error?: string; message?: string } | null | undefined;

/**
 * The client address. On Fly the proxy sets Fly-Client-IP and clients cannot override it; locally there is
 * no proxy, so fall back to the socket address. X-Forwarded-For is not trusted: anyone can write it.
 */
function clientKey(req: Request): string {
  return req.get('fly-client-ip') ?? req.socket.remoteAddress ?? 'unknown';
}

/** POST /signin/demo. Fresh rate limits per app, so each test starts clean. */
export function createDemoSignin() {
  const perClient = createRateLimiter(PER_CLIENT);
  const overall = createRateLimiter(OVERALL);

  return async function signinDemo(req: Request, res: Response) {
    if (!perClient(clientKey(req)) || !overall('all')) {
      return res.status(429).json({ message: 'Too many test accounts. Try again in a few minutes.' });
    }
    const passCode = config.JWT_PASS;
    if (!passCode) return res.status(500).json({ message: 'internal server error' });

    // Random credentials nobody ever sees: the session cookie is the only way in.
    const username = `demo-${randomBytes(6).toString('hex')}`;
    const password = await Bun.password.hash(randomBytes(24).toString('base64url'));

    let userId: string | null = null;
    try {
      const user = await prisma.user.create({ data: { username, name: DEMO_NAME, password }, select: { userId: true } });
      const id: string = user.userId;
      userId = id;

      const created = (await responseManager.putRequest({ type: 'CREATE_USER', payload: { userId: id } })) as EngineReply;
      if (!created?.success) throw new Error(`engine refused the user: ${created?.error ?? 'no answer'}`);

      const credited = (await responseManager.putRequest({
        type: 'RAMP_USER',
        payload: { userId: id, credit: DEMO_CREDIT_USDC },
      })) as EngineReply;
      if (!credited?.success) throw new Error(`credit failed: ${credited?.message ?? 'no answer'}`);
    } catch (error) {
      console.log('demo signin failed-', error);
      if (userId) await prisma.user.delete({ where: { userId } }).catch(() => {});
      return res.status(503).json({ message: 'The exchange is still waking up. Try again in a moment.' });
    }

    const token = jwt.sign({ userId, username, name: DEMO_NAME, isDemo: true }, passCode, { expiresIn: '1d' });
    return res
      .status(201)
      .cookie('Authorization', token, sessionCookieOptions())
      .json({ message: 'test account ready', userId, username, name: DEMO_NAME, isDemo: true });
  };
}
