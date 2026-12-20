/**
 * Contract-test harness: the real routes and middleware on an ephemeral port,
 * with the engine (responseManager) and the database (prisma) replaced by fakes.
 * Import this before anything from ../../src.
 */
import { mock } from 'bun:test';
import jwt from 'jsonwebtoken';

process.env.DATABASE_URL ??= 'postgres://test/test';
process.env.JWT_PASS = 'test-jwt-secret';

export type EngineCall = { type: string; payload: Record<string, unknown> };

export const engine = {
  calls: [] as EngineCall[],
  reply: { success: true } as Record<string, unknown>,
  /** Per request type replies; a type not listed gets `reply`. A promise that never settles is a hung engine. */
  replies: {} as Record<string, unknown>,
  reset() {
    this.calls = [];
    this.reply = { success: true };
    this.replies = {};
  },
};

export type FakeUser = { userId: string; username: string; name: string; password: string };

export const db = {
  createdMarkets: [] as unknown[],
  users: [] as FakeUser[],
  deletedUserIds: [] as string[],
  /** What `SELECT 1` does: resolve, reject, or hang. */
  ping: 'ok' as 'ok' | 'fail' | 'hang',
  reset() {
    this.createdMarkets = [];
    this.users = [];
    this.deletedUserIds = [];
    this.ping = 'ok';
  },
};

mock.module('../../util', () => ({
  generateId: () => 'test-id',
  responseManager: {
    putRequest: async (request: EngineCall) => {
      engine.calls.push(request);
      return request.type in engine.replies ? engine.replies[request.type] : engine.reply;
    },
  },
}));

mock.module('../../lib/db', () => ({
  prisma: {
    $queryRaw: () => {
      if (db.ping === 'fail') return Promise.reject(new Error('connection refused'));
      if (db.ping === 'hang') return new Promise(() => {});
      return Promise.resolve([{ '?column?': 1 }]);
    },
    user: {
      create: async (args: { data: Omit<FakeUser, 'userId'> }) => {
        const user = { userId: `user-${db.users.length + 1}`, ...args.data };
        db.users.push(user);
        return { userId: user.userId };
      },
      delete: async (args: { where: { userId: string } }) => {
        db.deletedUserIds.push(args.where.userId);
        db.users = db.users.filter((u) => u.userId !== args.where.userId);
        return {};
      },
    },
    market: {
      create: async (args: { data: unknown }) => {
        db.createdMarkets.push(args.data);
        return { id: 'market-1' };
      },
    },
  },
}));

export function tokenFor(userId: string): string {
  return jwt.sign({ userId, username: userId }, process.env.JWT_PASS!);
}

export async function startApp() {
  const { default: express } = await import('express');
  const { default: cookieParser } = await import('cookie-parser');
  const { registerRoutes } = await import('../../src/routes/index');
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  registerRoutes(app);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as { port: number };
  return {
    url: (path: string) => `http://127.0.0.1:${port}${path}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
