/**
 * Tiny in-memory limiter for login attempts. The app is a single local
 * process, so memory is enough; it resets on restart.
 */
export function createLimiter({ max, windowMs }: { max: number; windowMs: number }) {
  const hits = new Map<string, number[]>();
  return {
    /** Returns false when `key` has used up its attempts in the window. */
    allow(key: string, now = Date.now()): boolean {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      hits.set(key, recent);
      return recent.length < max;
    },
    fail(key: string, now = Date.now()) {
      hits.set(key, [...(hits.get(key) ?? []), now]);
    },
    reset(key: string) {
      hits.delete(key);
    },
  };
}
