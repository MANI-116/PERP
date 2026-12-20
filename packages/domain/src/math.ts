/** Integer division rounding towards +∞, for a > 0 or a = 0, b > 0. */
export function ceilDiv(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new Error('ceilDiv: divisor must be positive');
  return a <= 0n ? -(-a / b) : (a + b - 1n) / b;
}

/** Integer division rounding towards −∞, for b > 0. */
export function floorDiv(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new Error('floorDiv: divisor must be positive');
  const q = a / b;
  return a < 0n && q * b !== a ? q - 1n : q;
}
