/** Plain names for markets, as the design shows them ("Bitcoin", "BTC"). */
const NAMES: Record<string, { name: string; ticker: string }> = {
  BTCUSDT: { name: "Bitcoin", ticker: "BTC" },
  ETHUSDT: { name: "Ethereum", ticker: "ETH" },
  SOLUSDT: { name: "Solana", ticker: "SOL" },
  XRPUSDT: { name: "XRP", ticker: "XRP" },
  BNBUSDT: { name: "BNB", ticker: "BNB" },
  DOGEUSDT: { name: "Dogecoin", ticker: "DOGE" },
};

/** Falls back to the symbol without its quote currency, e.g. "AVAXUSDT" → "AVAX". */
export function marketName(symbol: string): { name: string; ticker: string } {
  const known = NAMES[symbol.toUpperCase()];
  if (known) return known;
  const ticker = symbol.toUpperCase().replace(/(-PERP|USDT|USD)$/, "");
  return { name: ticker, ticker };
}
