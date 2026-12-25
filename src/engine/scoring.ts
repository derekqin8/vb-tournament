import type { Score } from "./types";

export interface ScoreRules {
  target: number;
  cap: number;
}

export const DEFAULT_RULES: ScoreRules = { target: 21, cap: 25 };

/** Win-by-2 up to a hard cap. True when play would have ended at this score. */
function isFinished(hi: number, lo: number, { target, cap }: ScoreRules): boolean {
  if (hi === cap) return cap === target ? lo < hi : hi - lo === 1 || hi - lo === 2;
  if (hi === target) return hi - lo >= 2;
  return hi > target && hi < cap && hi - lo === 2;
}

/** Returns a message for the person entering the score, or null when it's valid. */
export function scoreError(score: Score, rules: ScoreRules = DEFAULT_RULES): string | null {
  const { a, b } = score;
  if (![a, b].every((n) => Number.isInteger(n) && n >= 0)) return "Scores must be whole numbers.";
  if (a === b) return "Matches can't end in a tie. Play one more rally.";
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (isFinished(hi, lo, rules)) return null;
  const stillInPlay = hi < rules.target || (hi < rules.cap && hi - lo === 1);
  if (!stillInPlay) return "That score isn't possible under the match rules.";
  return score.timeExpired ? null : "This match hadn't finished. Mark it as time ran out.";
}
