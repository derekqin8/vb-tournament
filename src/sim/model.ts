import type { Rng, Score } from "../engine";

export interface MatchLength {
  target: number;
  cap: number;
  /** What fits in the time cap at about 28 seconds a rally. */
  maxRallies: number;
}

/** To 21, cap 25, 20 minutes. */
export const STANDARD_MATCH: MatchLength = { target: 21, cap: 25, maxRallies: 43 };

/** A standard bell-curve draw. */
export function normal(rng: Rng): number {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

/** Rally by rally. `effect` sets how much a gap in average team skill tilts each rally. */
export function playMatch(
  gap: number,
  effect: number,
  rng: Rng,
  { target, cap, maxRallies }: MatchLength = STANDARD_MATCH,
): Score {
  const p = 1 / (1 + Math.exp(-effect * gap));
  let a = 0;
  let b = 0;
  for (let rally = 1; ; rally++) {
    if (rng() < p) a++;
    else b++;
    const hi = Math.max(a, b);
    if ((hi >= target && Math.abs(a - b) >= 2) || hi === cap) return { a, b };
    if (rally >= maxRallies && a !== b) return { a, b, timeExpired: true };
  }
}
