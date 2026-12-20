-- Quantity unit change: whole coins -> base units (coins x QTY_SCALE, QTY_SCALE = 1e8).
-- See docs/testing-strategy.md section 2 and docs/known-issues.md (issue 2, resolved).
--
-- Every stored quantity is multiplied by 100000000. Prices, fees and money are unchanged.
-- Columns are BIGINT (max 9223372036854775807), so this holds up to ~92,233,720,368 coins per row;
-- a larger value raises "bigint out of range" and Prisma rolls the whole migration back.
--
-- Not touched:
--   "Order"."slippage" is not a quantity.
--   "Market"."scale" is the fee / mark-price scale, not a quantity scale.
--   "Snapshot"."snapshot" rows with "schemaVersion" = 1 hold whole-coin quantities; the engine
--   converts them on load (packages/engine/structures/snapshotMigration.ts), so they stay as they are.

-- Orders: requested and filled quantity.
UPDATE "Order" SET "qty" = "qty" * 100000000, "filled" = "filled" * 100000000;

-- Fills (trades).
UPDATE "Transaction" SET "qty" = "qty" * 100000000;

-- Candle volume is the sum of fill quantities.
UPDATE "Candle" SET "volume" = "volume" * 100000000;
