# @repo/domain

Pure, dependency-free finance functions shared by the engine and the frontend, so a preview in the UI and the
engine's result can never disagree. Everything is `bigint` in engine units (see `src/units.ts` and
[docs/testing-strategy.md §2](../../docs/testing-strategy.md)).

Quantities are **base units**: coins × `QTY_SCALE` (1e8). 1 base unit = 0.00000001 coin.

| Function | Invariant |
|---|---|
| `parseQty("0.05")` → `5_000_000n` | exact decimal coin string → base units; rejects > 8 decimals, zero, negatives, exponents |
| `formatQty(5_000_000n)` → `"0.05"` | base units → coin string |
| `minQty(market)` | smallest order, 1 base unit for now (one place for a future per-market step) |
| `notional(price, qty)` | `ceil(price × qty / QTY_SCALE)`; both sides of a fill use the same value (C1) |
| `initialMargin({ entry, qty, leverage })` | M1, rounds up |
| `maxLeverage(mmr)` | M2: `min(50, floor(1 / (2·m)))` |
| `isSolventAtOpen({ entry, qty, initialMargin, mmr })` | L5 |
| `liquidationPrice({ side, entry, qty, initialMargin, mmr })` | L1–L4, rounding R |
| `unrealizedPnl({ side, entry, mark, qty })` | P1, rounds down (against the trader) |
| `closeBasis({ side, basis, qty, closeQty })` | P2, released cost basis: up for a long, down for a short |
| `realizedPnl({ side, basis, exitNotional })` | P2, exact; zero-sum across the two sides of a fill |
| `fee(notional, rate, scale)` | F1–F2, rounds up |

`@repo/domain/testing` holds the test helpers: `usd()`, `coins()`, `mmrPct()`, `feeRatePct()`, builders and a seeded PRNG
(`mulberry32`, `forAll`). Never import it from production code.

```bash
bun test --cwd packages/domain
```
