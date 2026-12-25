import { START_RATING } from "./rating";
import { shuffled, type Rng } from "./rng";
import type { Match, PlayerId, Ratings, Round } from "./types";

/** Repeat teammates outweigh repeat opponents by far. Opponents becoming teammates is fine. */
const TEAMMATE_WEIGHT = 100;
const OPPONENT_WEIGHT = 1;
/** Penalty for a 100-point gap between team averages; grows with the square of the gap. */
const BALANCE_WEIGHT = 300;

export interface DrawOptions {
  /** When given, teams in each match are balanced by average rating (session 2). */
  ratings?: Ratings;
  /** More restarts give a better draw but take longer. */
  restarts?: number;
}

/** Splits exactly 2 x teamSize x courts players into matches on courts 1, 2, ... */
export function drawTeams(
  playerIds: readonly PlayerId[],
  teamSize: number,
  history: readonly Round[],
  rng: Rng,
  { ratings, restarts = 10 }: DrawOptions = {},
): Match[] {
  const n = playerIds.length;
  const perCourt = 2 * teamSize;
  if (n === 0 || n % perCourt !== 0) throw new Error(`Can't fill courts with ${n} players`);

  const index = new Map(playerIds.map((id, i) => [id, i]));
  const mates = new Float64Array(n * n);
  const opps = new Float64Array(n * n);
  const count = (table: Float64Array, xs: PlayerId[], ys: PlayerId[]) => {
    for (const x of xs) {
      for (const y of ys) {
        const i = index.get(x);
        const j = index.get(y);
        if (i !== undefined && j !== undefined && i !== j) table[i * n + j]++;
      }
    }
  };
  for (const m of history.flatMap((r) => r.matches)) {
    if (m.voided) continue;
    count(mates, m.teamA, m.teamA);
    count(mates, m.teamB, m.teamB);
    count(opps, m.teamA, m.teamB);
    count(opps, m.teamB, m.teamA);
  }
  const rating = playerIds.map((id) => ratings?.get(id) ?? START_RATING);

  // slots: court 0 team A, court 0 team B, court 1 team A, ...
  const courtCost = (slots: number[], court: number): number => {
    const start = court * perCourt;
    let cost = 0;
    let gap = 0;
    for (let i = 0; i < perCourt; i++) {
      const p = slots[start + i];
      const onA = i < teamSize;
      gap += onA ? rating[p] : -rating[p];
      for (let j = i + 1; j < perCourt; j++) {
        const q = slots[start + j];
        // Squared, so a third time together is worse than two separate repeats.
        cost +=
          onA === j < teamSize
            ? TEAMMATE_WEIGHT * mates[p * n + q] ** 2
            : OPPONENT_WEIGHT * opps[p * n + q] ** 2;
      }
    }
    if (ratings) cost += BALANCE_WEIGHT * (gap / teamSize / 100) ** 2;
    return cost;
  };

  const courts = n / perCourt;
  let best: number[] = [];
  let bestCost = Infinity;
  for (let attempt = 0; attempt < restarts && bestCost > 0; attempt++) {
    const slots = shuffled(playerIds.map((_, i) => i), rng);
    const costs = Array.from({ length: courts }, (_, c) => courtCost(slots, c));
    let total = costs.reduce((a, b) => a + b, 0);
    for (let step = 0; step < 60 * n && total > 0; step++) {
      const i = Math.floor(rng() * n);
      const j = Math.floor(rng() * n);
      const ci = Math.floor(i / perCourt);
      const cj = Math.floor(j / perCourt);
      if (Math.floor(i / teamSize) === Math.floor(j / teamSize)) continue;
      [slots[i], slots[j]] = [slots[j], slots[i]];
      const newI = courtCost(slots, ci);
      const newJ = ci === cj ? 0 : courtCost(slots, cj);
      const change = newI + newJ - costs[ci] - (ci === cj ? 0 : costs[cj]);
      if (change <= 0) {
        costs[ci] = newI;
        if (ci !== cj) costs[cj] = newJ;
        total += change;
      } else {
        [slots[i], slots[j]] = [slots[j], slots[i]];
      }
    }
    if (total < bestCost) {
      bestCost = total;
      best = slots;
    }
  }

  const ids = best.map((i) => playerIds[i]);
  return Array.from({ length: courts }, (_, c) => ({
    court: c + 1,
    teamA: ids.slice(c * perCourt, c * perCourt + teamSize),
    teamB: ids.slice(c * perCourt + teamSize, (c + 1) * perCourt),
  }));
}
