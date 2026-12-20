# Known issues and open decisions

Found during step 0 of the redesign (branch `feat/redesign`, December 2026). Each item says where the problem is, why
it matters, and what is needed to close it. When an item is fixed, move it to **Resolved** with the commit.

Units and test rules: [testing-strategy.md](testing-strategy.md).

---

## Critical bugs (not fixed yet)

### 1. Liquidations never trigger from live prices

- **Where:** `UPDATE_MARKPRICE` in `apps/engine/engineManager.ts`, and the engine bootstrap in `apps/engine/index.ts`.
- **What happens:**
  - Mark-price updates look the market up by Binance symbol (`BTCUSDT`), but markets are keyed by id, so every update is dropped.
  - If one did match, `BigInt("65000.10")` throws on the decimal string, and the value is not scaled to 1e8 anyway.
  - On bootstrap, `markPrice` is read from the DB in `market.scale` units (1e6) into code that expects 1e8, so it starts 100× too small.
- **Why it matters:** positions are never liquidated however far the price moves, so the exchange can become insolvent. The
  unrealized PnL and equity shown to users are also wrong.
- **To fix:**
  - Look markets up by id, or keep a symbol→id map.
  - Parse decimal prices exactly into `PRICE_SCALE`.
  - Convert the DB mark price from `market.scale` to `PRICE_SCALE` on bootstrap.
  - Add a scenario test: a mark update across `Lp` liquidates the position (invariant L6).

### 3. Fee and maintenance-margin rates use mismatched units

- **Where:** `scripts/reset-prod-demo.ts` (the seed), the `apps/engine/events/createMarket.ts` defaults, `Position.MMR_SCALE = 1000`,
  and `market.calculatetax` (rate ÷ `market.scale`).
- **What happens today:**
  - The seed sets `mmr: 50`, which reads as **5%** maintenance margin. From 20x leverage a position can be liquidated the moment it opens.
  - Seeded fees work out to **0.001%** taker and **0.0005%** maker.
  - The `createMarket` defaults work out to **5%** taker and **2%** maker.
- **Likely intent:** basis points for all three: 0.5% maintenance margin, 0.1% taker, 0.05% maker.
- **Decision needed:** confirm basis points, then change the scales and migrate stored markets and snapshots. This is a data
  and scale change, not a formula change.

---

## Deployment notes

- `ADMIN_TOKEN` must be set for the backend, or `POST /admin/market` answers 503. Requests send it as the `x-admin-token` header.
- `AUTH_COOKIE_DOMAIN=.manivathala.com` must be set for the frontend in production, or logout does not clear the session cookie.
  A backend `/signout` endpoint would be cleaner.
- The frontend has its own `bun.lock`, but the repo is a Bun workspace that installs from the root `bun.lock`. A stale
  `apps/frontend/perpx-frontend/node_modules` loads two copies of React. Check how Vercel installs (root lockfile or app
  lockfile) before deploying.

---

## Behaviour changes to be aware of

- **Quantities are base units (coins × 1e8).** `POST /order` takes `qty` as a decimal coin string (`"0.05"`);
  every response (positions, orders, fills, depth, open interest, candle and ticker volume) returns qty as a
  base-unit integer string. Engine snapshots are schema v2. Run `bun --bun prisma migrate deploy` in `packages/db`
  once to convert stored rows.
- **Realized PnL uses a cost basis.** A fill moves one rounded notional between the two sides, and a partial
  close releases cost basis rounded against the trader, so money is conserved exactly. Closing fees now come out
  of the settlement instead of the remaining margin.
- **`effectiveLeverage` rounds to the nearest whole x** (margin is rounded up, so floor showed 3x as 2x).

- **Market orders are immediate-or-cancel with 5% price protection.** They never fill beyond best price + 5%, and any unfilled
  part is cancelled, which releases its margin. Previously they could sweep the whole book (and crash on the margin check),
  and an unfilled part stayed locked forever.
- **Cancel answers 200 or 400** with the engine's reason, instead of 204.
- **`GET /positions/closed/:marketId` is removed.** It could only ever return open positions. There is no closed-position
  history by product decision.

---

## Waking screen and test accounts

- **Cold start is not measured.** `COLD_START_ESTIMATE_S = 60` in `apps/frontend/perpx-frontend/lib/waking/state.ts` drives
  "It takes about a minute". To measure: suspend the Fly machine, open the landing page, and time the first request to the
  first 200 from `/api/health/engine`, `/api/health/account` and `/ws/health` in `fly logs`. Then update the constant.
- **Health PINGs go through the engine stream.** `GET /health/engine` adds a `PING` to `engine-stream` (at most one a second,
  shared by every caller). PING changes no state and uses no event id, but it stays in the stream and is replayed on restart.
  Trim the stream (`XTRIM`) if it grows.
- **Test accounts are never cleaned up.** Each `POST /signin/demo` adds a user row (random username, hashed random password)
  and an engine user. A periodic cleanup of old `demo-*` users is needed eventually.
- **ADL is not built.** `Engine.handleBankRuptcy` has a TODO for auto-deleveraging; the landing page says so.

## Smaller items

- **Fractional quantity follow-ups.** The legacy `components/OrderrForm.tsx` still floors the typed quantity (frontend,
  owned by the frontend work). `apps/engine/fundingRate.ts` is scaled but still not wired into the engine (C2 is open).
  The manual scripts `apps/engine/tests/scenarios/scenario-01…14.ts` (not run by `bun test`) still pass raw integers,
  which now mean base units. A resting order whose margin lock is a few units short after rounding (or a close order
  whose fill re-opens because the position shrank under it) is now funded from the user's available balance instead
  of throwing `locked balance logic got skewed`; it still throws if the balance cannot cover it.

- **Type errors left as they were:** `apps/engine` has 19 distinct TypeScript errors, `apps/backend` 2 and `packages/engine` 1.
  None were introduced by step 0, and the backend dropped from 24.
- **Lint errors left as they were:** 11 in `Orderbook`, `OrderrForm`, `Stakes` and `socketManager`. Those files are replaced in the Trade step.
- **Commits that don't type-check on their own:** commits `162f28f`–`9d6898b` don't type-check alone, because the ES2020
  target fix came later in `eb30a2c`. The branch tip is fine.

---

## Resolved

| Issue | Commit |
|---|---|
| Snapshot restore dropped every open position (`reservedByOrderId` serialized as `{}`) | `411d7c6` |
| Market order could fill beyond its locked margin and crash the engine | `411d7c6` |
| Anyone could cancel anyone's order; an unknown order id could stop engine startup | `a2a2d9d` |
| `POST /admin/market` was unauthenticated, and every success returned a 500 | `a2a2d9d` |
| No leverage cap; positions could be opened already liquidatable | `ab2f08a` |
| Positions had no market id; the closed-positions endpoint returned open positions | `9cb4b66` |
| Logout could not clear the httpOnly session cookie | `6f14e58` |
| 2. The smallest order was one whole coin. Quantity is now base units (`QTY_SCALE` = 1e8); the API takes a decimal coin string (≤ 8 decimals); the minimum is `minQty(market)` = 1 base unit. Needs migration `20261220000000_qty_base_units` run once; v1 engine snapshots convert on load | `cdbc6e0`…`d174252` (branch of this change) |
| Money leaks found by the new C1 property: closing fees were cut from margin that was then paid back in full; a failed fee cut was added to the exchange twice; the flip path cut the wrong fee; fee cuts did not move a position in the liquidation index | `98c15c6` |

## Found while building the remaining screens (2026-12-20)

- **A short market order that opens a position throws "locked balance logic got skewed".** The engine locks margin at best bid − 5% (`market.ts`, `engine.ts` lock logic) but the fill debits at the bid, which costs more. The UI doesn't block it. Reported by the Trade agent, reproduced with a temporary engine test; not fixed.
- **`GET /orders/open/:marketId` only returns `OPEN` and `FILLED`** (`apps/backend/src/handlers/queries.ts`). A partly filled resting limit order in state `PARTIALLY_FILLED` may be missing from Open orders.
- **`GET /equity/available`'s `equity` leaves out margin held in open positions.** Portfolio computes account value itself (available + locked + Σ(margin + unrealised PnL)).
- **Cancelled and rejected orders look the same in the database** (both `CLOSED`), so Past orders can't call either "Cancelled".
- **Test accounts from the one-click flow are never cleaned up**, and `PING` entries stay in the engine stream.
- **Run the quantity migration before using old local data:** `packages/db/prisma/migrations/20261220000000_qty_base_units`. It multiplies order, fill and candle quantities by 1e8. Not run on any database yet.
- **Fixed:** the engine crashed on restart when stream entries were still pending (`acknowledgeRecoveredPel` called `xPending` with a range; this client needs `xPendingRange`).
