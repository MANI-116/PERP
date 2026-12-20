# candleaggregator

To install dependencies:

```bash
bun install
```

To run:

```bash
bun run index.ts
```

This project was created using `bun init` in bun v1.3.14. [Bun](https://bun.com) is a fast all-in-one JavaScript runtime.

## Units

Candle prices (`open`, `high`, `low`, `close`) are USD × 1e8. `volume` is the sum of fill quantities in **base units** (coins × `QTY_SCALE`, 1e8): `500000000` is 5 coins. `trades` is a count. Backend `GET /candles` and the tickers' `volume24h` return these values unchanged.
