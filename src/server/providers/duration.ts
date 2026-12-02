export type MappedDuration = {
  requestedS: number;
  targetS: number;
  /** True when the model can't produce the requested duration exactly. */
  mapped: boolean;
};

/**
 * Picks the allowed duration closest to the requested one.
 * Ties go to the longer option (more footage to trim than too little).
 */
export function mapDuration(requestedS: number, allowed: readonly number[]): MappedDuration {
  if (allowed.length === 0) throw new Error("Model has no allowed durations");
  let best = allowed[0];
  for (const d of allowed) {
    const diff = Math.abs(d - requestedS);
    const bestDiff = Math.abs(best - requestedS);
    if (diff < bestDiff || (diff === bestDiff && d > best)) best = d;
  }
  return { requestedS, targetS: best, mapped: best !== requestedS };
}
