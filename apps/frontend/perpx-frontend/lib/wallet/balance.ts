/**
 * The wallet balance is the collateral the account holds, before unrealised PnL: available, margin in open
 * positions, and margin held for open orders. Shares are basis points of the total, rounded down.
 * Engine units: USD × 1e8.
 */
export type WalletParts = { available: bigint; inPositions: bigint; inOrders: bigint };

export type WalletBalance = { total: bigint; shares: Record<keyof WalletParts, bigint> };

const BPS = 10_000n;

export function walletBalance(parts: WalletParts): WalletBalance {
  const total = parts.available + parts.inPositions + parts.inOrders;
  const share = (value: bigint) => (total > 0n && value > 0n ? (value * BPS) / total : 0n);
  return {
    total,
    shares: {
      available: share(parts.available),
      inPositions: share(parts.inPositions),
      inOrders: share(parts.inOrders),
    },
  };
}
