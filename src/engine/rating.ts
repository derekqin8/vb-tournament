import type { Match, PlayerId, Ratings, Round } from "./types";

export const START_RATING = 1000;

export interface EloOptions {
  k: number;
  /** Extra weight for a decisive win: 0.5 means up to 1.5x at a 10-point margin. */
  marginBonus: number;
}

export const DEFAULT_ELO: EloOptions = { k: 32, marginBonus: 0.5 };

export function countsForResults(m: Match): boolean {
  return !!m.score && !m.voided;
}

export function average(ids: readonly PlayerId[], ratings: Ratings): number {
  let sum = 0;
  for (const id of ids) sum += ratings.get(id) ?? START_RATING;
  return sum / ids.length;
}

/** Rating change for team A; team B's is the negative. */
export function eloChange(m: Match, ratings: Ratings, elo: EloOptions = DEFAULT_ELO): number {
  const { a, b } = m.score!;
  const expected = 1 / (1 + 10 ** ((average(m.teamB, ratings) - average(m.teamA, ratings)) / 400));
  const margin = 1 + (elo.marginBonus * Math.min(Math.abs(a - b), 10)) / 10;
  return elo.k * margin * ((a > b ? 1 : 0) - expected);
}

/**
 * Rebuilds ratings from scratch, so a corrected score is applied consistently.
 * Every match in a round uses the ratings from the start of that round.
 */
export function replayRatings(
  playerIds: readonly PlayerId[],
  rounds: readonly Round[],
  elo: EloOptions = DEFAULT_ELO,
): Ratings {
  const ratings: Ratings = new Map(playerIds.map((id) => [id, START_RATING]));
  for (const round of rounds) {
    const changes = round.matches
      .filter(countsForResults)
      .map((m) => ({ m, delta: eloChange(m, ratings, elo) }));
    for (const { m, delta } of changes) {
      for (const id of m.teamA) ratings.set(id, (ratings.get(id) ?? START_RATING) + delta);
      for (const id of m.teamB) ratings.set(id, (ratings.get(id) ?? START_RATING) - delta);
    }
  }
  return ratings;
}
