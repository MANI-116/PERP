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
  reset() {
    this.calls = [];
    this.reply = { success: true };
  },
};

export const db = {
  createdMarkets: [] as unknown[],
  reset() {
    this.createdMarkets = [];
  },
};

mock.module('../../util', () => ({
  generateId: () => 'test-id',
  responseManager: {
    putRequest: async (request: EngineCall) => {
      engine.calls.push(request);
      return engine.reply;
    },
  },
}));

mock.module('../../lib/db', () => ({
  prisma: {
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
