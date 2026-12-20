import { ceilDiv } from './math';

/** F1/F2: notional × rate / scale, rounded up in the exchange's favour. Never negative. */
export function fee(notional: bigint, rate: bigint, scale: bigint): bigint {
  if (notional < 0n || rate < 0n) throw new Error('fee: notional and rate must not be negative');
  return ceilDiv(notional * rate, scale);
}
