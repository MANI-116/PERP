/** Pure quote maths for the bot. Prices are whole USD (what POST /order takes); qty is a decimal coin string. */

export type Quote = { price: number; qty: string };

/** Coins worth about `notionalUsd` at `price`, as a decimal string with at most 6 decimals (never 0). */
export function qtyFor(notionalUsd: number, price: number): string {
  const q = Math.max(notionalUsd / price, 0.000001);
  return q.toFixed(6).replace(/\.?0+$/, '');
}

export function ladder(o: { ref: number; levels: number; halfSpreadBps: number; stepBps: number; notionalUsd: number }) {
  const bids: Quote[] = [];
  const asks: Quote[] = [];
  let lastBid = Infinity;
  let lastAsk = -Infinity;
  for (let i = 0; i < o.levels; i++) {
    const bps = (o.halfSpreadBps + i * o.stepBps) / 10_000;
    // Round away from the reference, and force at least $1 between levels so none collapse together.
    const bid = Math.min(Math.floor(o.ref * (1 - bps)), lastBid - 1, Math.ceil(o.ref) - 1);
    const ask = Math.max(Math.ceil(o.ref * (1 + bps)), lastAsk + 1, Math.floor(o.ref) + 1);
    if (bid > 0) bids.push({ price: bid, qty: qtyFor(o.notionalUsd, bid) });
    asks.push({ price: ask, qty: qtyFor(o.notionalUsd, ask) });
    lastBid = bid;
    lastAsk = ask;
  }
  return { bids, asks };
}

/** One step of a random walk that is pulled back toward the mark price and never leaves ±band. */
export function walk(price: number, mark: number, band: number, rand: () => number): number {
  const step = (rand() - 0.5) * 0.0008 * mark;
  const pull = (mark - price) * 0.02;
  return Math.min(mark * (1 + band), Math.max(mark * (1 - band), price + step + pull));
}
