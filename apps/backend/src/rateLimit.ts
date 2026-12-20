/**
 * Sliding-window rate limit kept in memory. Fine for the single backend process this app runs; a restart
 * resets it. Refused requests are not counted, so a client that keeps trying is let in once the window moves.
 */
export function createRateLimiter({
  limit,
  windowMs,
  now = Date.now,
}: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): (key: string) => boolean {
  const hits = new Map<string, number[]>();

  return (key) => {
    const at = now();
    const recent = (hits.get(key) ?? []).filter((t) => at - t < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(at);
    hits.set(key, recent);
    // Drop keys whose window has passed, so the map does not grow without bound.
    if (hits.size > 10_000) {
      for (const [k, times] of hits) if (times.every((t) => at - t >= windowMs)) hits.delete(k);
    }
    return true;
  };
}
