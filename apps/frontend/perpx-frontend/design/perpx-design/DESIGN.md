# PerpX design spec

This folder is the reference for the new PerpX UI. Rebuild it in the existing app's stack. Do not ship these files.

## How to read the files

- `desktop/*.dc.html` and `mobile/*.dc.html` hold one screen each: markup with inline styles, then a script with the state and the calculations.
- They are source files for a design tool. They need its `support.js`, so they do not run when opened in a browser.
- `{{name}}` is a value returned by `renderVals()` in the same file. `<sc-for>` is a list `.map()`. `<sc-if>` is a conditional.
- Desktop and mobile share the same content. Build one responsive component for each screen, not two.

| File | Screen |
|---|---|
| Main | Landing page |
| SignIn | Log in, and one-click test account |
| Waking | Shown while sleeping backend services start |
| Markets | Market list with search |
| Trade | Trading, with a Simple / Pro switch |
| Portfolio | Account value, breakdown, past trades |
| Wallet | Balance, test funds, withdrawal, reset |
| Risk | Crash simulator and insurance fund |

## Tokens

| Token | Value | Use |
|---|---|---|
| bg | #0E1116 | Page |
| surface | #151A21 | Cards, inputs |
| line | #20262E | Dividers |
| control-line | #566170 | Input and outline-button borders |
| text | #EEF1F5 | Text, primary button fill |
| muted | #98A2B0 | Secondary text |
| long | #45B88D | Long and profit text |
| long-fill | #1A7F5A | Long button, white text |
| short | #F0757E | Short and loss text |
| short-fill | #C7404C | Short button, white text |
| liquidation | #E3B04B | Liquidation and positions near it only |
| accent | #7FA8F5 | Test mode, logo, focus ring |

- Font: Geist, weights 400, 500 and 600, with tabular numbers.
- Large numbers: weight 500, letter-spacing -0.035em.
- Buttons are pills, at least 44px high. The order card has a 24px radius.
- Primary button: `text` fill with `bg` text. Secondary: transparent with a `control-line` border.

## Rules

- One main thing per screen. Extra detail opens on click.
- Never show profit or loss by colour alone. Keep the + or - sign.
- Amber means liquidation. Do not use it for anything else.
- Test mode is always visible in the header while the test account is open.

## Trade: Simple and Pro

This is one route and one component with a `pro` flag. Switching must not navigate or unmount. Typed values stay.

| | Simple | Pro |
|---|---|---|
| Chart | Line | Candles from the same prices |
| Price size | up to 76px | 44px |
| Market stats | Hidden | Index, funding, open interest, volume |
| Order book | Hidden | Shown; a click selects Limit and fills the price |
| Order card | Market or Limit, quantity, leverage, what you pay, liquidation | Also order value, fee, available |
| Positions | Distance to liquidation and PnL | Also size, entry, margin, liquidation price |
| Open orders | Limit price and Cancel | Also size and margin held |

### Order types

Both types are in Simple and Pro, for long and short. Market is the default.

| | Market | Limit |
|---|---|---|
| Price field | Hidden | Opens, filled with a price just below the market for long, just above for short |
| Help line | "Opens now, at about 98,413." | "Waits until Bitcoin falls to 98,000.0. Cancel any time." |
| Button | "Long 0.05 BTC" | "Long 0.05 BTC at 98,000.0" |
| Result | Added to Your positions | Added to Open orders, moves to positions when it fills |
| Fee | Taker | Maker while it waits |

- A long limit above the market, or a short limit below it, fills straight away as a taker. The help line says so. Follow the engine if it does something else.
- The liquidation price uses the limit price for a waiting order.
- An empty limit price turns the button off, with the text "Enter a limit price".
- Keep the typed price when the user switches type or view.

### Quantity

The user enters how much to trade, not the margin.

- The field takes BTC or USDC. Switching the unit converts the value and keeps the order the same.
- Under the field, show the other unit: "Worth 4,920.63 USDC" or "About 0.05 BTC".
- `order value = quantity * price`. `you pay (margin) = order value / leverage`. For a waiting limit order, the price is the limit price.
- Moving the leverage slider changes what you pay, not the quantity.
- If what you pay is more than the available balance, turn the button off with "Not enough USDC".
- Send the quantity to the API in BTC. Use the engine's minimum quantity and step, and round down so an order never goes over budget.

## Waking up screen

Three candles stand for three backend services: Prices, Engine, Account. Each candle wakes when its own service answers. Never run it on a fixed timer. The times in the file (3, 6.5 and 11 seconds) are for the demo only. Match the candles to the real services if they differ.

How to connect it:

1. As soon as the landing page loads, send a request to each service's health endpoint, without waiting for the answer. They start waking while the visitor reads. The landing page must not need the backend to render.
2. When the visitor opens the test account, check all services. If all answer within 800ms, go straight to Trade and never show this screen.
3. Otherwise show it and check each service every 2 seconds. Give each request its own timeout, so one slow service does not block the others. Mark a service awake only when it can do real work, for example when Prices has received its first price.
4. If one service needs another to start first, wake them in that order.
5. When all are awake, show "Start trading". If the visitor does nothing, open Trade after 2 seconds.

| State | When | What changes |
|---|---|---|
| Sleeping | Not answering yet | Grey, eyes closed, breathing, floating z |
| Awake | Service answered | Turns green, opens its eyes, stretches and hops once |
| Ready | All awake | Candles hop in turn, "Start trading" appears |
| Slow | After 60 seconds | "Almost there", the wait goes on |
| Not answering | After 120 seconds | "Try again", plus a link to the crash simulator |

- Clicking a sleeping candle makes it open one eye for about a second.
- The progress line may ease forward while waiting, but must not reach the end before all services are awake.
- The message changes every 6 seconds. Check that each one is true for the real system.
- The crash simulator on Risk must work without the backend, using sample positions, because this screen links to it.
- Set the "about a minute" text from a real cold-start time.
- With reduced motion, keep the colour and text changes and drop the movement.

## Motion

- Easing: `cubic-bezier(.2,.8,.2,1)`.
- Simple / Pro: 0.7s for size and position, about 0.5s for fades.
- Numbers: each digit rolls to its new value in 0.6s.
- Charts: draw in from the left in 1.4s. The last point pulses.
- Chart hover: the main number shows the value under the pointer.
- Risk: "Play a crash" moves prices from 0 to -15% in about 5 seconds.
- With `prefers-reduced-motion: reduce`, turn all of this off.

## Replace with real data

Every price, balance, trade, fee and limit in these files is an example. Take them from the existing API and WebSocket.

- The design assumes 0.5% maintenance margin, 0.02% maker fee, 0.05% taker fee and leverage from 2x to 50x. Use the engine's real rules.
- The formula here for isolated margin is long `entry*(1 - 1/lev)/(1 - mmr)` and short `entry*(1 + 1/lev)/(1 + mmr)`. Use the engine's function if it differs.
- Remove the random price ticks, generated charts and generated order book.
- Batch or throttle fast WebSocket updates (about 2 to 4 visible changes a second), so the rolling numbers stay smooth.

## Needs backend support

- A test account with test USDC, open positions and past trades.
- The screens use `reviewer@perpx.test` / `review-perpx` as placeholder credentials.
- A way to add test funds and reset the account.
- A separate copy for each reviewer is recommended, so they do not change each other's data.
