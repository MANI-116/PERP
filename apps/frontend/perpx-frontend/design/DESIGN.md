# PerpX Design System

A dark-only, dense trading UI. This document is the rationale; the values live in
[`design-tokens.json`](./design-tokens.json) and should be mirrored in
[`app/globals.css`](../app/globals.css) `@theme`. Open
[`design-preview.html`](./design-preview.html) in a browser to see every token and
component recipe rendered.

The system is **extracted, not invented**: every color, size and radius below is
already in the codebase. The work here was picking one value where the code uses
several, fixing the values that fail contrast, and naming them so components can
use `bg-panel` instead of `bg-[#18181b]` / `bg-zinc-900`.

---

## 1. Principles

1. **Hue means money.** Green and red are reserved for direction: buy/sell,
   up/down, profit/loss. Nothing decorative gets a market color. That includes
   the wordmark, focus rings and links.
2. **Elevation by surface, not shadow.** Panels are separated by a 1-step change
   in surface lightness and an 8px gutter. Shadows appear only on things that
   float (modals, sheets, tooltips).
3. **Numbers don't move.** Every number is `tabular-nums` and right-aligned in
   columns, so a ticking price never shifts the layout.
4. **13px is the default inside a panel.** Trading surfaces are dense on purpose;
   14px is the default on everything outside the workspace (market list, auth,
   account).
5. **Neutral by default, one emphasis at a time.** A row has at most one
   colored value. Labels are muted, values are default, and the one thing that
   matters is strong or colored.

---

## 2. Color

### Surfaces (darkest → lightest)

| Token | Value | Use | Replaces |
|---|---|---|---|
| `bg` | `#09090b` | Page, gutters between panels | `bg-black`, `#08090c`, `#0b0d10` |
| `inset` | `#101216` | Inputs and segmented controls *recessed into* a panel | `bg-black/40` on auth inputs |
| `inset-hover` | `#171a1f` | Hover on an inset segment | — |
| `panel` | `#18181b` | Every panel and card | `bg-zinc-900`, `#18181b` |
| `raised` | `#27272a` | Row hover, skeletons, chips, menus | `bg-zinc-800` |
| `overlay` | `#08090c` | Chart scrims, at 80% | `#080b10` |

**Why inset is darker than panel:** inputs read as wells you type *into*. The
order form already works this way. The auth pages get there differently
(`bg-black/40` over zinc-900), so the order form's explicit value becomes the
standard, since it is the most-used screen.

### Lines

| Token | Value | Use |
|---|---|---|
| `line` | `#1d2025` | Dividers inside a panel (orderbook spread rule, banner stat separators) |
| `line-strong` | `#252930` | Control borders, panel header bottom rule. Replaces `border-zinc-800` |
| `line-focus` | `#41464e` | Border of a field while it has focus |

### Text

Contrast ratios are measured on `panel` (#18181b). WCAG AA for body text is 4.5:1.

| Token | Value | Ratio | Use | Replaces |
|---|---|---|---|---|
| `fg-strong` | `#ffffff` | 17.7 | Titles, active tab, headline price | `text-white`, `zinc-50/100` |
| `fg` | `#e6e8eb` | 14.4 | Values, body | `zinc-200` |
| `fg-2` | `#c2c7cf` | 10.4 | Secondary values (fee, margin rows) | `zinc-300` |
| `muted` | `#8b929b` | 5.6 | Labels, headers, units, **placeholders** | `zinc-400`, `zinc-500` |
| `muted-hover` | `#a0a6ad` | 7.2 | Hover on muted links/tabs | `#aeb4bb` |
| `disabled` | `#52525b` | 2.3 | Disabled controls **only** | `zinc-600` |

`zinc-500` (#71717a, **3.67:1**) is used 38 times for readable text, and `zinc-600`
(**2.29:1**) is used for placeholders. Both fail AA. They map to `muted`.

### Market

| Token | Value | Use |
|---|---|---|
| `up` | `#0ecb81` | Buy/long, price up, +P&L. Text **and** fill (8.3:1 as text) |
| `up-hover` / `up-active` | `#18d98d` / `#0cb972` | Fill states |
| `on-up` | `#000000` | Text on an up fill (9.9:1) |
| `down` | `#f23645` | Sell/short, price down, −P&L, form errors. **Text only** (4.55:1) |
| `down-solid` | `#e02a3b` | **New.** Fill behind white text on sell buttons |
| `down-solid-hover` | `#f23645` | Hover fill |
| `on-down` | `#ffffff` | Text on a down fill |

**Why `down-solid` exists:** white on `#f23645` is **3.90:1**, which fails AA at
13px/500, and the "Sell / Short" button is the most important control in the app.
`#e02a3b` gets white text to 4.60:1 and looks almost the same next to the green.
Keep `#f23645` for red *text*, because it passes there and a darker red would drop
below 4.5:1 on `panel`.

**Tints:** use Tailwind opacity modifiers on the market tokens, not new hex values:
`bg-up/10` (depth bar), `bg-up/15` (cumulative depth), `bg-down/10` + `border-down/30`
(error banner), and 30% for chart volume bars.

### Action and focus

| Token | Value | Use |
|---|---|---|
| `action` | `#e6e8eb` | Primary button outside trading (log in, sign up, retry), with black text |
| `action-hover` | `#ffffff` | |
| focus ring | `fg` 2px, offset 2px | All keyboard focus |

**Why the focus ring changes from green to neutral:** the current outline is
`--color-up`. Tabbing onto "Sell / Short" draws a green ring around a red button,
and focus on any control reads as a buy signal. A neutral ring carries no
direction.

### Chart (lightweight-charts)

| Option | Value |
|---|---|
| `layout.background` | `panel` |
| `layout.textColor` | `muted`, replacing `#687386` (3.70:1, fails) and `#8993a3` |
| grid lines | `rgba(255,255,255,0.025)` |
| crosshair | `rgba(255,255,255,0.16)`, label bg `#151a22` |
| candles | `up` / `down` for body, border and wick |
| volume | `up` / `down` at 30%, replacing Tailwind `green-500`/`red-500` rgba, which are a different green and red from the candles |

Since lightweight-charts takes JS strings, export these from a
`lib/chartTheme.ts` instead of repeating literals in `CandlestickChart.tsx`.

---

## 3. Typography

**Family:** Geist Sans for UI, Geist Mono for IDs/hashes only. Prices stay in Geist
Sans with `tabular-nums`, which is more readable than mono at 13px and still
fixed-width.

**Scale.** It maps to the sizes in use; the counts are occurrences in `app/` + `components/`.

| Token | Size / line | Weight | Use | Today |
|---|---|---|---|---|
| `text-xs` | 12 / 16 | 400 | Timestamps, helper text, badges | `text-xs` ×16 |
| **`text-ui`** | **13 / 18** | 400–500 | Default inside trading panels | `text-[13px]` ×98 |
| `text-sm` | 14 / 20 | 400–500 | Default outside the workspace | `text-sm` ×71 |
| `text-title` | 15 / 20 | 600 | Market symbol, mobile panel titles | `text-[15px]` ×2, `text-[17px]` |
| `text-lg` | 18 / 28 | 600 | Headline mark price, section headings | `text-[18px]`, `text-lg` |
| `text-xl` | 20 / 28 | 600 | Balances, page titles | `text-xl` |
| `text-4xl` | 36 / 40 | 600 | Empty and error states | `text-3xl`…`6xl` (one each) |

**Weights:** 400 values, 500 labels and active tabs, 600 buttons/prices/headings,
700 for the wordmark only. The `font-bold` on balances in `UserModal` should be 600.

**Uppercase labels** (column headers, stat labels): `text-ui text-muted uppercase
tracking-wide` (0.025em). Today headers mix `tracking-wide` and `tracking-wider`.
Eyebrows on the loading and starting screens use `tracking-eyebrow` (0.16em),
which replaces 0.15, 0.16, 0.18em and `widest`.

**Numbers:** `tabular-nums` on every price, size, balance, percentage and countdown.
Right-align numeric columns.

---

## 4. Spacing, sizing, radius

**Spacing:** 4px grid. Allowed steps: `0.5 1 1.5 2 3 4 5 6 8`. The code already
mostly uses these; `2.5` (25 uses, mostly list-row padding) is tolerated for rows
but shouldn't spread.

| Context | Value |
|---|---|
| Gutter between workspace panels | 8px (`gap-2`) |
| Dense panel padding (orderbook, banner) | 12px (`px-3`) |
| Standard panel padding (order form, cards) | 16px (`p-4`) |
| Between form groups | 20px (`mt-5`) |
| Label → field | 6px (`mb-1.5`) |

**Control heights**

| Token | px | Use |
|---|---|---|
| `row-book` | 22 | Orderbook row |
| `control-sm` | 32 | Chips, timeframe buttons, % shortcuts |
| `control-md` | 36 | Buy/sell segmented control |
| `control-lg` | 40 | Inputs, submit buttons, panel header |
| `control-touch` | 44 | Every interactive control below `md` |

**Radius:** a radius matches the size of what it rounds.

| Token | px | Use |
|---|---|---|
| `rounded-sm` | 4 | Skeleton bars, badges |
| `rounded-md` | 6 | **Every control** (inputs, buttons, segmented) |
| `rounded-lg` | 8 | Cards and list items |
| `rounded-xl` | 12 | Workspace panels |
| `rounded-2xl` | 16 | Modals, bottom sheets |
| `rounded-full` | — | Avatars, coin logos, spinners, dots |

The `.field` and `.btn` classes in `globals.css` use 8px while the order form's
inputs use 6px. Controls are **6px**.

---

## 5. Elevation, motion, layers

**Shadow:** none on panels or cards. `shadow-overlay` =
`0 24px 80px rgba(0,0,0,.32), 0 0 0 1px #252930` for modals, sheets and tooltips.
Remove the white glow on the starting-backend card and the `shadow-xl` on the
login/signup cards, which sit flat on `bg`.

**Motion**

| Token | Value | Use |
|---|---|---|
| `duration-fast` | 120ms | Hover/press colors |
| `duration-base` | 150ms | Tab underline, field border, segment fill |
| `duration-slow` | 220ms | Modal/sheet enter, banner fade-in |
| `ease-snappy` | `cubic-bezier(.2,0,0,1)` | All of the above |

Rules: use `transition-colors`, not `transition-all` (10 uses). Use
`active:scale-[0.98]` only on primary buttons. Price ticks never animate their
position; at most a 150ms color flash. The reduced-motion override in
`globals.css` stays as it is.

**Z-index:** `10` raised content within a panel, `40` mobile nav / trade action bar,
`50` modals and sheets, `100` toasts.

**Breakpoints:** `md` (768) switches from mobile tabs to the desktop workspace, and `lg`
(1024) shows the full market banner. Avoid `sm`/`xl`, which add states nobody
tests.

---

## 6. Drop-in `@theme` for `app/globals.css`

Replaces the current `@theme` block. The existing names `surface`, `surface-2`,
`muted-2` have **zero** utility usages today (every component hardcodes hex), so
renaming them breaks nothing.

```css
@import "tailwindcss";

@theme inline {
  --font-sans: var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-geist-mono), ui-monospace, SFMono-Regular, monospace;
}

@theme {
  /* surfaces */
  --color-bg: #09090b;
  --color-inset: #101216;
  --color-inset-hover: #171a1f;
  --color-panel: #18181b;
  --color-raised: #27272a;
  --color-overlay: #08090c;

  /* lines */
  --color-line: #1d2025;
  --color-line-strong: #252930;
  --color-line-focus: #41464e;

  /* text */
  --color-fg-strong: #ffffff;
  --color-fg: #e6e8eb;
  --color-fg-2: #c2c7cf;
  --color-muted: #8b929b;
  --color-muted-hover: #a0a6ad;
  --color-disabled: #52525b;

  /* market */
  --color-up: #0ecb81;
  --color-up-hover: #18d98d;
  --color-up-active: #0cb972;
  --color-on-up: #000000;
  --color-down: #f23645;
  --color-down-solid: #e02a3b;
  --color-down-solid-hover: #f23645;
  --color-on-down: #ffffff;

  /* actions */
  --color-action: #e6e8eb;
  --color-action-hover: #ffffff;

  /* type */
  --text-ui: 0.8125rem;
  --text-ui--line-height: 1.125rem;
  --text-title: 0.9375rem;
  --text-title--line-height: 1.25rem;
  --tracking-eyebrow: 0.16em;

  /* elevation & motion */
  --shadow-overlay: 0 24px 80px rgb(0 0 0 / 0.32), 0 0 0 1px #252930;
  --ease-snappy: cubic-bezier(0.2, 0, 0, 1);
  --animate-fade-in: fade-in 220ms var(--ease-snappy) both;

  @keyframes fade-in {
    from { opacity: 0; transform: translateY(-2px); }
    to   { opacity: 1; transform: none; }
  }
}

:where(a, button, input, select, textarea, [tabindex]):focus-visible {
  outline: 2px solid var(--color-fg);
  outline-offset: 2px;
}
```

This also fixes two silent bugs:

- **Geist never renders.** `layout.tsx` loads Geist and sets `--font-geist-sans`,
  but nothing maps it to `--font-sans`, so the app falls back to the system font.
- **`animate-[fadeIn_0.2s_ease-out]` is a no-op.** No `fadeIn` keyframes exist.
  Use `animate-fade-in` ([Login.tsx:107](../components/Login.tsx#L107),
  [SignUp.tsx:105](../components/SignUp.tsx#L105)).

---

## 7. Component recipes

These are the canonical class strings. When one repeats three or more times, give it a
component (`<Panel>`, `<Field>`, `<Button>`, `<SideToggle>`) rather than a CSS class.

```txt
Panel          rounded-xl bg-panel
Panel header   flex h-10 items-center border-b border-line-strong px-3 text-ui font-medium text-fg-strong
Field          flex h-10 items-center rounded-md border border-line-strong bg-inset
               transition-colors duration-150 focus-within:border-line-focus
Field input    h-full min-w-0 flex-1 bg-transparent px-3 text-right text-ui tabular-nums
               text-fg-strong outline-none placeholder:text-muted
Field label    mb-1.5 flex justify-between text-ui text-muted
Side toggle    grid grid-cols-2 overflow-hidden rounded-md border border-line-strong bg-inset
  ├ buy on     h-9 text-ui font-semibold bg-up text-on-up
  ├ sell on    h-9 text-ui font-semibold bg-down-solid text-on-down
  └ off        h-9 text-ui font-medium text-muted hover:bg-inset-hover hover:text-fg-strong
Tab            relative pb-2.5 text-ui text-muted hover:text-muted-hover
  └ active     font-medium text-fg-strong + 1px bg-fg-strong underline
Submit buy     h-10 w-full rounded-md bg-up text-ui font-semibold text-on-up hover:bg-up-hover active:bg-up-active
Submit sell    h-10 w-full rounded-md bg-down-solid text-ui font-semibold text-on-down hover:bg-down-solid-hover
Primary btn    h-10 rounded-md bg-action text-sm font-semibold text-black hover:bg-action-hover active:scale-[0.98]
Secondary btn  h-10 rounded-md border border-line-strong text-sm font-medium text-fg hover:bg-raised
Column header  text-ui font-medium uppercase tracking-wide text-muted
Stat           value: text-ui tabular-nums text-fg   label: mt-0.5 text-ui uppercase tracking-wide text-muted
Book row       relative grid min-h-[22px] grid-cols-3 items-center px-1 text-ui tabular-nums
  depth bar    absolute inset-y-0 right-0 bg-up/10 (or bg-down/10)
List row       rounded-lg p-2.5 transition-colors hover:bg-raised/50
Error banner   animate-fade-in rounded-md border border-down/30 bg-down/10 px-3 py-2.5 text-xs text-down
Skeleton       animate-pulse rounded-sm bg-raised
Modal / sheet  rounded-2xl bg-panel shadow-overlay
```

---

## 8. Findings from the current codebase

The order in which to fix them:

| # | Issue | Where | Fix |
|---|---|---|---|
| 1 | Geist is loaded but never applied | [globals.css](../app/globals.css), [layout.tsx:34](../app/layout.tsx#L34) | `@theme inline --font-sans` (§6) |
| 2 | Tokens exist but 0 components use them; ~180 hardcoded hex values across 21 files (on 55 lines of OrderrForm alone) | [OrderrForm.tsx](../components/OrderrForm.tsx), [Orderbook.tsx](../components/Orderbook.tsx), [MarketBanner.tsx](../components/MarketBanner.tsx) | Swap `[#xxxxxx]` → token utilities (map in §2) |
| 3 | Two parallel palettes: trading screens use custom hex, other pages use `zinc-*` (on ~190 lines) | [user/page.tsx](../app/(private)/user/page.tsx), [Home.tsx](../components/Home.tsx), [Stakes.tsx](../components/Stakes.tsx) | Map zinc → tokens (§2 "Replaces") |
| 4 | White on `#f23645` sell button is 3.90:1 (fails AA) | [OrderrForm.tsx:391](../components/OrderrForm.tsx#L391), [:769](../components/OrderrForm.tsx#L769) | `bg-down-solid` |
| 5 | `zinc-500` text (3.67:1) and `zinc-600` placeholders (2.29:1) fail AA | 38 + 19 uses | `text-muted` |
| 6 | Chart axis text `#687386` is 3.70:1 | [CandlestickChart.tsx:496](../components/CandlestickChart.tsx#L496) | `muted` |
| 7 | Volume bars use Tailwind green/red, not the candle colors | [CandlestickChart.tsx:419](../components/CandlestickChart.tsx#L419), [:466](../components/CandlestickChart.tsx#L466) | `up`/`down` at 30% |
| 8 | Wordmark "Perp" is sell-red in the header but green on the loading screen | [LoggedInHeader.tsx:29](../components/LoggedInHeader.tsx#L29), [LoggedOutHeader.tsx:23](../components/LoggedOutHeader.tsx#L23), [loading.tsx:38](../app/loading.tsx#L38) | Neutral `fg-strong` wordmark (Principle 1) |
| 9 | Logo is an `<h2 onClick>`, which keyboard users can't reach | same header lines | `<Link href="/">` |
| 10 | Green focus ring reads as "buy" | [globals.css](../app/globals.css) | Neutral ring (§6) |
| 11 | `fadeIn` animation is undefined | [Login.tsx:107](../components/Login.tsx#L107), [SignUp.tsx:105](../components/SignUp.tsx#L105) | `animate-fade-in` |
| 12 | `transition-all` on form controls | [Login.tsx:92](../components/Login.tsx#L92), [OrderrForm.tsx:369](../components/OrderrForm.tsx#L369) (+8) | `transition-colors` |
| 13 | Controls use both 6px (order form) and 8px (`.field`, `.btn`) radius | [globals.css](../app/globals.css) | 6px everywhere |
| 14 | Decorative white glow and `shadow-xl` on flat cards | [StartingBackendPage.tsx:56](../components/StartingBackendPage.tsx#L56), [Login.tsx:74](../components/Login.tsx#L74) | Remove; flat `panel` on `bg` |

**AI-slop check:** this UI is mostly clean. It has no gradient backgrounds, no
purple-to-blue, no glassmorphism cards and no scroll animations. The only items
are #14 (decorative glow) and a `blur-3xl` blob on [loading.tsx:18](../app/loading.tsx#L18).
The look is close to existing exchanges, which is right for this audience: traders
expect the conventions. Distinctiveness belongs in polish (number formatting,
state feedback, motion restraint), not in a novel palette.

### Suggested migration order

1. Paste §6 into `globals.css` (font, keyframes, focus ring). Low risk, visible win.
2. Order form, orderbook and market banner: replace hex with tokens, and switch sell to `down-solid`.
3. Add `lib/chartTheme.ts` and point `CandlestickChart.tsx` at it.
4. Home, auth and user pages: replace zinc with tokens.
5. Extract `<Panel>`, `<Field>`, `<Button>`, `<SideToggle>` once the classes are stable.
6. Add a lint guard: `grep -rE '\[#[0-9a-fA-F]{3,6}\]|zinc-' components app` should return nothing.
