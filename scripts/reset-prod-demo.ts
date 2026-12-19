/**
 * Wipe ALL data in the target Postgres + Redis and seed only the markets.
 * Intended for preparing a clean production demo.
 *
 * Stop the app (engine!) BEFORE running this and fully restart it AFTER:
 * the engine holds state in memory and periodically writes snapshots, so a
 * live (or merely suspended) engine would resurrect the old state.
 *
 * Usage:
 *   DATABASE_URL=... REDIS_URL=... NODE_ENV=production \
 *     bun scripts/reset-prod-demo.ts --yes-wipe-everything
 */
import { RedisClient } from "bun";
import { createPrismaClient } from "@repo/db";

const CONFIRM_FLAG = "--yes-wipe-everything";

const { DATABASE_URL, REDIS_URL } = process.env;
if (!DATABASE_URL || !REDIS_URL) {
  throw new Error("DATABASE_URL and REDIS_URL must be set");
}

const dbHost = new URL(DATABASE_URL).hostname;
const redisHost = new URL(REDIS_URL).hostname;
console.log(`Target Postgres: ${dbHost}`);
console.log(`Target Redis:    ${redisHost}\n`);

if (!process.argv.includes(CONFIRM_FLAG)) {
  console.log(`Dry run. Re-run with ${CONFIRM_FLAG} to wipe and seed.`);
  process.exit(0);
}

const markets = [
  {
    symbol: "BTC-PERP",
    name: "BTC-PERP",
    slug: "btc-perp",
    scale: 1_000_000n,
    markPrice: 65_000_000_000n,
    mmr: 50n,
    takerRate: 10n,
    makerRate: 5n,
  },
  {
    symbol: "ETH-PERP",
    name: "ETH-PERP",
    slug: "eth-perp",
    scale: 1_000_000n,
    markPrice: 3_500_000_000n,
    mmr: 50n,
    takerRate: 10n,
    makerRate: 5n,
  },
];

const prisma = await createPrismaClient(DATABASE_URL);
if (!prisma) throw new Error("unable to connect to the database");

const redis = new RedisClient(REDIS_URL);

try {
  console.log("1. Clearing PostgreSQL...");
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`
      TRUNCATE TABLE
        "Transaction", "Order", "Candle", "Market",
        "User", "Snapshot", "EngineState"
      RESTART IDENTITY CASCADE;
    `);
    for (const market of markets) {
      await tx.market.create({ data: market });
    }
  });

  const counts = {
    users: await prisma.user.count(),
    orders: await prisma.order.count(),
    transactions: await prisma.transaction.count(),
    candles: await prisma.candle.count(),
    snapshots: await prisma.snapshot.count(),
    engineState: await prisma.engineState.count(),
    markets: await prisma.market.count(),
  };
  console.log("   Postgres after reset:", counts);
  if (counts.markets !== markets.length) {
    throw new Error("market seed count mismatch");
  }

  console.log("2. Flushing Redis...");
  await redis.send("FLUSHDB", []);
  console.log(`   Redis keys remaining: ${await redis.send("DBSIZE", [])}`);

  console.log("\nDone. Now fully restart the app (not resume) so the engine");
  console.log("bootstraps from Postgres and writes a fresh snapshot.");
} catch (error) {
  console.error("\nRESET FAILED", error);
  process.exitCode = 1;
} finally {
  redis.close();
  await prisma.$disconnect();
}
