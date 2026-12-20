# @repo/domain

Pure, dependency-free finance functions shared by the engine and the frontend, so a preview in the UI and the
engine's result can never disagree. Everything is `bigint` in engine units (see `src/units.ts` and
[docs/testing-strategy.md §2](../../docs/testing-strategy.md)).

| Function | Invariant |
|---|---|
| `initialMargin({ entry, qty, leverage })` | M1, rounds up |
| `maxLeverage(mmr)` | M2: `min(50, floor(1 / (2·m)))` |
| `isSolventAtOpen({ entry, qty, initialMargin, mmr })` | L5 |
| `liquidationPrice({ side, entry, qty, initialMargin, mmr })` | L1–L4, rounding R |
| `unrealizedPnl({ side, entry, mark, qty })` | P1 |
| `fee(notional, rate, scale)` | F1–F2, rounds up |

`@repo/domain/testing` holds the test helpers: `usd()`, `mmrPct()`, `feeRatePct()`, builders and a seeded PRNG
(`mulberry32`, `forAll`). Never import it from production code.

```bash
bun test --cwd packages/domain
```
