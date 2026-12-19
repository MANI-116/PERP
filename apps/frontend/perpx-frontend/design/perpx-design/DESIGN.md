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
| Order book | Hidden | Shown; a click fills the limit price |
| Order card | Amount, leverage, liquidation | Also limit price, position size, fee, available |
| Positions | Distance to liquidation and PnL | Also size, entry, margin, liquidation price |
| Open orders | Price and Cancel | Also size and margin held |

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
