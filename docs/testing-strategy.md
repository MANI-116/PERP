# Testing strategy

How PerpX is tested, and the rules every contributor (human or agent) follows.
Engine-specific coverage notes live in [`apps/engine/tests/README.md`](../apps/engine/tests/README.md).
Open bugs and pending decisions found while testing: [`known-issues.md`](known-issues.md).

**Correctness of money comes first.** A green suite that encodes a wrong formula is worse than a red one.

---

## 1. Rules

1. **Tests come from finance, not from the code.** Every expected value is derived by hand from the domain
   definition and written out in the test as a worked example. A test must never compute its expected value by
   calling the function under test, or a copy of it.
2. **Never weaken a test to make it pass.** If a test fails, the code is presumed wrong. A test may only change
   when it is shown to contradict the domain. Record every such change in the [corrections log](#7-test-corrections-log)
   with the reasoning, and flag it in the commit message (`test-correction:`).
3. **Test first.** Write the failing test, watch it fail for the right reason, then write the code.
4. **One behaviour per test.** Name it `should <outcome> when <condition>`, for example
   `should liquidate a long when mark falls to the liquidation price`.
5. **Integers in, integers out.** The engine uses `bigint` with fixed scales. Tests state values in human units
   through the unit helpers (`usd("98412.5")`, `pct("0.5")`), so the scale is never hand-typed twice.
6. **Rounding is part of the spec.** Wherever integer division truncates, the test states which way it must round
   (see [invariant R](#rounding)).

---

## 2. Units (verified, pinned by `apps/engine/tests/structuresTests/units.test.ts` and `packages/domain/src/qty.test.ts`)

Constants live in `@repo/domain` (`PRICE_SCALE`, `QTY_SCALE`, `MMR_SCALE`).

| Quantity | Representation | Source |
|---|---|---|
| Price (orders, positions, liquidation) | USD × `PRICE_SCALE` (1e8). The API sends **whole USD**; `parseCreateOrderPayload` multiplies by 1e8 | `apps/engine/events/createOrder.ts` |
| Money (collateral, margin, PnL, notional) | USD × 1e8. Onramp `credit` is whole USD × 1e8 | `apps/engine/events/rampUser.ts` |
| Quantity | base units, coins × `QTY_SCALE` (1e8). The API sends a **decimal coin string** with at most 8 decimals (`"0.05"`); `parseQty` (`@repo/domain`) converts it exactly. The smallest order is `minQty(market)` = 1 base unit = 0.00000001 coin. Engine responses (positions, orders, fills, depth, open interest, candle volume) carry qty as a **base-unit integer string** | `CreateOrderSchema`, `parseCreateOrderPayload`, `packages/domain/src/qty.ts` |
| Notional | `ceil(price × qty / QTY_SCALE)`, USD × 1e8. The same rounded notional moves from buyer to seller on a fill, so fills are exactly zero-sum | `notional()` in `@repo/domain` |
| Position cost basis | the notional a position opened with (sum of its opening fills), USD × 1e8. `avgPrice` is derived from it | `Position.costBasis` |
| Maintenance margin rate (`mmr`) | per-mille: `mmr / 1000` | `Position.MMR_SCALE = 1000n` |
| Fee rate (`takerRate`, `makerRate`) | `rate / taxationScale`. On bootstrap from the DB, `taxationScale = market.scale` | `market.ts` `calculatetax`, `apps/engine/index.ts:101` |
| DB `market.markPrice` | USD × `market.scale` (the seed uses 1e6), **not** 1e8 | `scripts/reset-prod-demo.ts`, `queries.ts:544` |
| Leverage | integer multiple | `orderSchema` |

What the seed in `scripts/reset-prod-demo.ts` means today:

- `mmr: 50n` → 50 / 1000 = **5%**. Above 10x leverage (initial margin under 10%), that leaves less than a 5% move to liquidation,
  and from 20x up a position is liquidatable at open.
- `takerRate: 10n`, `makerRate: 5n` with `scale: 1_000_000n` → **0.001%** taker and **0.0005%** maker.
- `createMarket` defaults (`mmr 5`, `taker 5`, `maker 2`, `taxationScale 100`) → 0.5% mmr, **5%** taker, **2%** maker.

The likely intent is **basis points** for all three (`/10_000`): mmr 50 bps = 0.5% (the design's assumption), taker 10 bps = 0.1%,
maker 5 bps = 0.05%. That is a data and scale decision, not a formula change. Do not change it without a migration plan,
because stored markets and snapshots depend on it.

Known unit bugs, not yet fixed:

- The engine bootstraps `markPrice` from the DB in `market.scale` units (1e6) into code that expects 1e8, so mark
  prices are 100× too small until a correct update arrives.
- `UPDATE_MARKPRICE` (`apps/engine/engineManager.ts`) looks a market up by Binance symbol (`BTCUSDT`), but markets are
  keyed by id, so the update is dropped. Even if it matched, `BigInt("65000.10")` throws on the decimal string and the
  value is not scaled to 1e8. **Liquidations therefore never trigger from live prices.**

---

## 3. Domain invariants

Each invariant is a test family. Worked examples go in unit tests. Where marked **(P)**, also write a property
test that loops over generated inputs (seeded PRNG, so failures reproduce).

Notation: entry price `E`, quantity `q`, initial margin `IM`, maintenance rate `m`, mark price `P`,
side sign `s` (+1 long, −1 short).

### L: Liquidation

- **L1 Definition (P).** The liquidation price `Lp` is the mark price where equity equals maintenance margin.
  With `q` in base units and `S = QTY_SCALE`: `IM + s·(Lp − E)·q/S = m·Lp·q/S`. Solving gives
  `Lp = (E·q − s·IM·S) / (q·(1 − s·m))`. Once `IM = E·q/(S·L)` the quantity cancels:
  `Lp = E·(1 − s/L) / (1 − s·m)`, so 0.05 BTC and 1 BTC at the same leverage share one `Lp`.
  Test by substituting the result back into the definition. Do not compare against the implementation's formula.
- **L2 Side ordering (P).** A long's `Lp` is below `E`. A short's `Lp` is above `E`.
- **L3 Monotonic in margin (P).** Adding margin moves `Lp` away from `E`. Removing margin moves it closer.
- **L4 Monotonic in leverage (P).** Higher leverage moves `Lp` closer to `E`.
- **L5 Opening must be solvent.** Reject any order where `IM ≤ m·E·q/S`, which is the same as `1/leverage ≤ m`.
  Such a position would be liquidatable at birth.
- **L6 Trigger.** The liquidation engine closes a long when `P ≤ Lp` and a short when `P ≥ Lp`, and never before.
- **L7 One source of truth.** The UI preview and the engine use the same shared function. A test asserts they agree
  for the same inputs.

### M: Margin and leverage

- **M1** `IM = E·q / (S·leverage)`, rounded **up** (one rounding, not notional-then-margin).
- **M2 Leverage bounds.** Accepted leverage is `minLeverage ≤ L ≤ maxLeverage(market)`, with
  `maxLeverage(market) = min(50, floor(1 / (2·m)))`. That keeps initial margin at least twice the maintenance
  margin at max leverage. Reject everything else with a clear error.
- **M3 Add margin.** Moves exactly `x` from available to the position. Available never goes negative. Equity is unchanged.

### P: Profit and loss

- **P1 (P)** Unrealized PnL = `s·(P − E)·q / S`, rounded **down** (towards −∞: a gain under one unit is not
  shown, a loss under one unit counts as a whole unit).
- **P2** A position keeps its cost basis `B` (the notional it opened with). Closing `q′ ≤ q` at price `X`
  realizes `s·(N(X, q′) − B′)` where `N(X, q′) = ceil(X·q′/S)` is the fill's notional and `B′ = B·q′/q` is the
  released basis, rounded **against the trader** (up for a long, down for a short; a full close releases all
  of `B`). It releases `floor(IM·q′/q)` of margin; the remainder stays with the position, so margin is never
  created or lost. `E` is unchanged for the rest.
- **P3** Adding to a position adds the fill's notional to `B` and its qty to `q`; `E = B·S/q` (rounded up for a
  long, down for a short, so the derived liquidation price errs towards safety).

### F: Fees

- **F1** A taker fill pays `notional × takerRate`, and the resting side pays `notional × makerRate`.
- **F2** Fees are rounded **up** (in the exchange's favour) and are never negative.

### C: Conservation (P)

- **C1** In a closed scenario, the following always add up to the same number:
  every user's available and locked collateral, plus realized PnL across users, plus fees collected, plus the
  insurance fund. That total equals the deposits. No money is created or destroyed by matching, closing, funding
  or liquidation. With fractional quantities this holds **exactly** because every fill moves one rounded notional
  `N` from buyer to seller. While positions are open the identity is
  `Σ(available + locked) + Σ IM + (exchange − exchange₀) − Σ s·B = deposits`
  (`scenarios/conservation.property.test.ts`, after every order, including partial fills, reduce-only trims and flips).
- **C2** Funding is zero-sum between longs and shorts, apart from rounding that goes to the insurance fund.

### O: Orders and ownership

- **O1** Only the owner can cancel an order. Cancelling someone else's order returns an error, and the book is unchanged.
- **O2 Reduce-only behaviour.** An opposite-side order is trimmed to the unreserved position quantity, so it can
  never flip a position.
- **O3** When every unit of a position is reserved by close orders, a new close order is rejected.
- **O4** Cancelling a close order releases its reserved quantity. Cancelling an opening order releases its locked margin exactly.
- **O5** An unknown order id returns an error and must not throw out of the engine loop.
- **O6 Marketable limit.** A long limit at or above the best ask, or a short limit at or below the best bid, matches
  straight away as a taker at the resting orders' prices (never worse than the limit). Whatever is left rests on the
  book at the limit price and pays the maker rate when it fills later. A limit that does not cross only rests.
  Equal to the best price counts as crossing (`getBestAsks`: `askPrice <= price`).
- **O7 Lock before matching.** The engine locks `floor(value / leverage) + floor(value × takerRate / scale)` and accepts
  the order only when available is **strictly more** than that. `value = qty × limit price / QTY_SCALE` for a limit
  order, and the same at `best ask + 5%` for a long market order or `best bid − 5%` for a short one. The order card turns its
  button off with "Not enough USDC" on exactly the same condition.
- **O8 Limit prices.** The API takes whole USD only. The order card's default limit sits 0.1% (whole dollars, at least 1)
  below the market for a long and above it for a short. The liquidation preview of a limit order uses the limit price.

### S: Snapshot and recovery

- **S1 (P)** `recover(snapshot(state))` gives the same state, and `snapshot(recover(s)) === s`, with reserved
  quantities, liquidation prices and margin included.

### Rounding

- **R** Integer division always rounds against the trader and in favour of solvency:
  - margin required: up
  - fees: up
  - a long's liquidation price: up
  - a short's liquidation price: down
  - order quantity derived from a USDC amount: down
  - notional of a fill: up, and the **same** number for both sides (zero-sum)
  - released cost basis on a partial close: up for a long, down for a short
  - unrealized PnL: down (towards −∞)
  - released margin on a partial close: down (the remainder stays in the position)

### U: UI logic (frontend)

- **U1 Value to quantity.** The trader enters a quantity, in the coin or as a USDC order value. A quantity is base
  units, `QTY_SCALE` (1e8) per coin, and the API takes it as an exact coin decimal ("0.05").
  From USDC, `qty = floor(value × QTY_SCALE / price)` at the market's step (`quantityStep()`, one base unit today),
  so the order value never exceeds the value typed. `order value = floor(price × qty / QTY_SCALE)`, what you pay is
  `ceil(order value / leverage)`, and moving leverage changes what you pay, never the quantity.
- **U1 Amount to quantity.** `qty = floor(amount × leverage × S / price)` base units, at the market's quantity
  step (`minQty(market)`, one base unit today). The margin
  required for `qty` must never exceed `amount`.
- **U2** PnL text always carries a `+` or `−` sign, never only a colour.
- **U3** Amber (`liquidation` token) is used only for liquidation prices and positions near them.
- **U4** Switching Simple and Pro keeps every typed value and never remounts the order card.
- **U5** Throttled live values update at most every 250 ms, and the last value always wins (nothing dropped at the end).
- **U6** With `prefers-reduced-motion: reduce`, rolling numbers and chart draw-in are static.
- **U7 Unit switch keeps the order.** USDC → coin writes the exact quantity the value buys, so the order is unchanged.
  Coin → USDC writes the value rounded **down** to the cent, so the order can shrink by under a cent's worth, never grow.

---

## 4. Layers

| Layer | What | Tooling | Where |
|---|---|---|---|
| Domain unit | Pure finance functions (liquidation, margin, PnL, fees, qty conversion) | `bun test` | `packages/engine/**/*.test.ts`, `apps/frontend/perpx-frontend/lib/**/*.test.ts` |
| Engine scenario | Event in, state and events out, through the real engine | `bun test` + existing `tests/scenarios/setup.ts` | `apps/engine/tests/scenarios` |
| Property | The invariants marked (P) | `bun test` + seeded PRNG helper | next to the unit tests, `*.property.test.ts` |
| API contract | Route auth, validation and response shape, with a fake response manager | `bun test` | `apps/backend/tests` |
| Component | Behaviour that matters to money or the design rules (U2–U6) | `bun test` + happy-dom + Testing Library | `apps/frontend/perpx-frontend/**/*.test.tsx` |
| Browser check | Each screen at 1440 px and 390 px, with reduced motion on | Manual checklist per step, Playwright later | PR description |

---

## 5. Making tests extensible

- **Builders, not literals.** `aMarket().withMmr(pct("0.5"))`, `aPosition().long().entry(usd("100")).qty(coins("2")).leverage(10)`.
  Quantities are always written through `coins()` (base units), never as raw integers.
  New cases add a line, not a new setup.
- **Table-driven worked examples.** Each row is one hand-checked example, with the arithmetic in a comment.
- **Shared invariant helpers.** For example `expectSolventAtOpen(position)` and `expectEquityEqualsMaintenanceAt(lp)`.
  Any new feature that touches positions calls them.
- **Seeded PRNG** (`mulberry32(seed)`). Print the seed when a property test fails.

---

## 6. Baseline (2026-12-20, branch `feat/redesign`, commit `20a5df9`)

`apps/engine`: **200 pass, 16 fail**. Every failure is in snapshot or recovery (S1):

- Engine Recovery Integration: restore preserves eventId and liquidationCounters
- Market Snapshot Recovery: market with position roundtrip; snapshot recover identical
- Order Lifecycle: multi-level fill sweeps across price levels (market order)
- Position Accounting Invariants: 4 recovery tests
- Position invariants checks: 5 recovery tests
- Position: recover from snapshot; snapshot to recover identical
- Snapshot Checksum: getSnapshot to createFromSnapshot roundtrip

Each one is triaged as either a code bug (fix the code) or a test that contradicts the domain (log it below).

**Triage result: all 16 were code bugs. No test was changed.**

- **15 recovery failures.** `Position.giveSnapshot` serialized `reservedByOrderId` with `entries().map(...)`, which returns an
  iterator, and an iterator serializes to `{}`. The value also used `toString` without calling it. The schema then rejected the
  snapshot, so `Position.createFromSnapshot` returned `null` for **every** position. In production, restoring from a snapshot
  would have lost every open position and its close reservations.
- **Multi-level market sweep.** A market order locks margin at best price + 5% slippage, but matching walked every level,
  so the fills could cost more than the locked margin and the engine threw `locked balance logic got skewed`. Fixed with
  **price protection**: a market order never fills beyond the price it locked margin for. Also, a partially filled market
  order used to keep margin locked for its unfilled quantity with no way to release it. Market orders are now
  immediate-or-cancel, and their lock is released once matching completes.

After the fix: `apps/engine` **226 pass, 0 fail**, with 10 new tests in
`position.recovery.test.ts`, `scenarios/market-order-protection.test.ts` and `support/support.test.ts`.

After step 0 was merged (`e83ec34`): `packages/domain` 67, `apps/engine` 256, `apps/backend` 17 and
`apps/frontend/perpx-frontend` 136, all passing with 0 failures.

After fractional quantities (QTY_SCALE 1e8, 2026-12-20): `packages/domain` **143**, `apps/engine` **290**,
`apps/backend` **33**, all passing. New: `qty.test.ts`, `scenarios/fractional-qty.test.ts`,
`scenarios/conservation.property.test.ts` (C1 after every order over 40 seeded runs of 60 random orders),
`structuresTests/snapshot-migration.test.ts`.

Unit-agnostic tests were left as they were: `orderbook`, `askTree`, `bidTree`, `dll`, `priceLevelObject`,
`market_order`, `market` and `marketManager` only count quantities (matching, levels, open interest) and never
turn them into money, so their small integers are still valid base-unit quantities.

---

## 7. Test corrections log

| Date | Test | Why the test was wrong (domain reasoning) | Reviewed by |
|---|---|---|---|
| 2026-12-20 | `integration.test.ts` › `GET_CLOSED_POSITIONS` › "returns empty for user with no closed positions" (**removed**) | Not wrong, but obsolete: the feature was removed. The engine deletes positions when they close, so `getClosedPositions` could only ever return open positions (it ignored its `'CLOSED'` argument). The product owner decided there is no closed-position history (only open/closed orders), so the route, handler, engine event, `UserManager.getClosedPositions` and this test were removed together. No assertion was weakened to make code pass. | orchestrator, 2026-12-21: approved |
| 2026-12-21 | `orderPreview.test.ts` › `previewOrder` (**replaced**, 10 tests) | Not wrong, but the input changed: the order card now takes a quantity, not the margin put in (DESIGN.md, Quantity). Each margin-based case was replaced by the same case stated in quantity: the U1 sizing case (500 USDC at 10x and 300 → 16 coins) became `quantityForValue` tests in `quantity.test.ts` plus a 16 × 300 preview; the liquidation (L1, L2, L4), fee (F1, F2), leverage cap (M2), empty and no-price cases keep their numbers with `qty: 50`; "smallest amount that buys one unit" became "below the minimum quantity"; "amount above available" became the engine's lock check (O7), with the boundary at exactly available. No expected value was loosened. | pending review |
| 2026-12-21 | `orderPreview.test.ts` › `viewPosition` (input **restated**) and the `previewOrder` replacements above | Not wrong: the quantity contract changed from whole coins to base units (`QTY_SCALE` = 1e8 per coin). Position and order quantities are now written as `50n × COIN` instead of `50`; every expected USD value is unchanged, because 50 coins are still 50 coins. | pending review |
| 2026-12-20 | `components/shell/shell.test.tsx` mock of `next/navigation` | Not wrong, and no assertion changed: the mock now also provides `useRouter`. Bun shares module mocks across test files, so the narrower mock broke other components under test (sign-in) that use `useRouter`. | pending review |
| 2026-12-20 | `apps/engine/tests/structuresTests/units.test.ts` › "should keep quantity as an unscaled integer of base units" → "should scale an API qty of 2 coins to 2 × 1e8 base units" | Old: `qty "2"` → `2n`. New: `"2"` → `200_000_000n`, plus fractional and rejection cases. The API string keeps its meaning (2 coins); only the internal unit changed. Also `Position(…, 1n, …)` → `coins('1')` in the mmr test. Unit change: qty base units (QTY_SCALE 1e8), approved by the user 2026-12-20. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `packages/domain/src/margin.test.ts`, `liquidation.test.ts`, `pnl-fees.test.ts` | Every `qty` literal `Nn` → `coins('N')`; expected USD values unchanged (same economic meaning). Unit change: qty base units (QTY_SCALE 1e8), approved by the user 2026-12-20. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `packages/domain/src/liquidation.property.test.ts` | qty range `1…1000` → `1…1000·QTY_SCALE` base units; the exact surplus is scaled by `QTY_SCALE` (`(IM·S + s·(P−E)·q)·M − m·P·q`); the L3 margin step `2·q` → `2·ceil(q/S)`, the smallest step that still moves the exact Lp by more than one price unit. Unit change: qty base units (QTY_SCALE 1e8), approved by the user 2026-12-20. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `packages/domain/src/testing/builders.ts` and `builders.test.ts` | Builders default to `coins('1')` and derive margin as `ceil(E·q/(S·L))`; builder tests use `coins()` and expect `3 coins = 300_000_000n`. Unit change: qty base units (QTY_SCALE 1e8), approved by the user 2026-12-20. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `apps/engine/tests/structuresTests/engine.test.ts`, `apps/engine/tests/integration.test.ts` | `qty: Nn` → `qty: Nn * QTY_SCALE` everywhere (60 + 58 sites); the one quantity assertion `filled "5"` → `"500000000"`. All money expectations unchanged. Unit change: qty base units (QTY_SCALE 1e8), approved by the user 2026-12-20. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `apps/engine/tests/structuresTests/position.test.ts` | Quantity arguments and `.qty` assertions × `QTY_SCALE`. The "margin per qty" ratio checks now compare margin per **coin** (`IM·S/qty`): per base unit both sides truncate to 0, which would make the test vacuous. Unit change: qty base units (QTY_SCALE 1e8), approved by the user 2026-12-20. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `position.recovery.test.ts`, `position.liquidation.test.ts`, `support/support.test.ts` | Quantities through `coins()`; the L7 property draws qty over `1…100·QTY_SCALE`. Unit change: qty base units (QTY_SCALE 1e8), approved by the user 2026-12-20. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `scenarios/cancel-order.test.ts`, `market-order-protection.test.ts`, `leverage-cap.test.ts`, `open-positions-payload.test.ts` | Order sizes through `coins()`; depth, reservations and the positions payload are asserted in base units (`'5'` → `coins('5').toString()`, `'2'` → `'200000000'`). Unit change: qty base units (QTY_SCALE 1e8), approved by the user 2026-12-20. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `scenarios/open-positions-payload.test.ts` › effective leverage, 100 × 1 at 3x | Expected value unchanged (`'3'`); the reasoning changed. The engine now rounds initial margin **up** (M1, as the domain always specified; it used to truncate), so IM = 33.33333334 and `floor(100 / 33.33333334) = 2` would show a 3x position as 2x. `effectiveLeverage` now rounds to the nearest whole x. Not a unit change: a consequence of applying M1 in the engine. | orchestrator (unit change approved by the user 2026-12-20) |
| 2026-12-20 | `lib/trade/units.test.ts` › `notionalOf` › "round a value below one engine unit down" (**restated**, now "up") | Not wrong when written: it assumed the engine floors the notional. The engine now rounds the notional up (`notional()` in `@repo/domain`, units table), so buyer and seller move the same number and fills are exactly zero-sum (C1). The preview must show what the engine charges. Same worked example: 98,765.43… units → 98,766, not 98,765. | orchestrator, pending review |
