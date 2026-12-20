/** Seeded PRNG for reproducible property tests. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform bigint in the inclusive range [min, max]. */
export function randomBigInt(next: () => number, min: bigint, max: bigint): bigint {
  if (max < min) throw new Error('randomBigInt: max < min');
  const span = max - min + 1n;
  // Two 32-bit draws give 64 bits, enough for every range the tests use.
  const hi = BigInt(Math.floor(next() * 2 ** 32));
  const lo = BigInt(Math.floor(next() * 2 ** 32));
  return min + (((hi << 32n) | lo) % span);
}

/** Run `check` for `runs` generated cases; the seed is reported on failure. */
export function forAll<T>(
  seed: number,
  runs: number,
  generate: (next: () => number) => T,
  check: (value: T) => void,
): void {
  const next = mulberry32(seed);
  for (let i = 0; i < runs; i++) {
    const value = generate(next);
    try {
      check(value);
    } catch (error) {
      const shown = JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? `${v}n` : v));
      throw new Error(`property failed (seed ${seed}, run ${i}) for ${shown}: ${String(error)}`);
    }
  }
}
