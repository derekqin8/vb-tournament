import { courtsUsed, minLadderMatches } from "./planning";
import { createRng, shuffled } from "./rng";
import { draftSession } from "./rounds";
import { computeRecords, played } from "./standings";
import type { PlayerId, Pool, Round } from "./types";

/** Players who have played enough session rounds to be placed in the top pool. */
export function topPoolEligible(playerIds: readonly PlayerId[], sessionRounds: readonly Round[]): Set<PlayerId> {
  const records = computeRecords(playerIds, sessionRounds);
  return new Set(playerIds.filter((id) => played(records.get(id)!) * 2 >= sessionRounds.length));
}

/**
 * One pool per court. The top pool is exactly two teams so nobody in it sits out;
 * everyone else is split evenly, with any extra players in the lowest pools.
 */
export function formPools(
  ranked: readonly PlayerId[],
  nets: number,
  teamSize: number,
  eligible: ReadonlySet<PlayerId> = new Set(ranked),
): Pool[] {
  const courts = courtsUsed(ranked.length, nets, teamSize);
  if (courts === 0) throw new Error("Not enough players for a ladder match");
  if (courts === 1) return [{ rank: 1, court: 1, players: [...ranked] }];

  const topSize = 2 * teamSize;
  const top = new Set(ranked.filter((id) => eligible.has(id)).slice(0, topSize));
  for (const id of ranked) {
    if (top.size >= topSize) break;
    top.add(id);
  }
  const rest = ranked.filter((id) => !top.has(id));
  const pools: Pool[] = [{ rank: 1, court: 1, players: ranked.filter((id) => top.has(id)) }];
  const lower = courts - 1;
  let start = 0;
  for (let i = 0; i < lower; i++) {
    const size = Math.floor((rest.length + i) / lower);
    pools.push({ rank: i + 2, court: i + 2, players: rest.slice(start, start + size) });
    start += size;
  }
  return pools;
}

/**
 * The full ladder for one pool, fixed before play starts.
 * A two-team pool is drawn so that no two players share a team in every match.
 * In larger pools, byes from the session rounds carry over, so whoever has sat out least sits first.
 */
export function draftLadder(
  pool: Pool,
  matches: number,
  teamSize: number,
  seed: number,
  sessionRounds: readonly Round[] = [],
  /** Check-in credits, so late arrivals don't sit out first. */
  byeCredits: ReadonlyMap<PlayerId, number> = new Map(),
): Round[] {
  if (pool.players.length === 2 * teamSize) return draftTwoTeamPool(pool, matches, teamSize, seed);
  return draftSession(
    {
      players: pool.players.map((id) => ({ id, status: "checked_in", byeCredit: byeCredits.get(id) ?? 0 })),
      history: sessionRounds,
      nets: 1,
      teamSize,
      stage: "ladder",
      pool: pool.rank,
      seed,
    },
    matches,
  ).map((r) => ({ ...r, matches: r.matches.map((m) => ({ ...m, court: pool.court })) }));
}

function draftTwoTeamPool(pool: Pool, matches: number, teamSize: number, seed: number): Round[] {
  if (matches < minLadderMatches(teamSize)) {
    throw new Error(`The ladder needs at least ${minLadderMatches(teamSize)} matches`);
  }
  const n = 2 * teamSize;
  const rng = createRng(seed);
  // side[m][p] is 1 when player p is on team A in match m.
  const cost = (side: number[][]) => {
    let total = 0;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        let together = 0;
        for (const s of side) if (s[p] === s[q]) together++;
        total += together * together + (together === matches ? 10_000 : 0);
      }
    }
    return total;
  };

  let best: number[][] = [];
  let bestCost = Infinity;
  for (let attempt = 0; attempt < 500 && (attempt < 10 || bestCost >= 10_000); attempt++) {
    const side = Array.from({ length: matches }, () =>
      shuffled<number>(Array.from({ length: n }, (_, i) => (i < teamSize ? 1 : 0)), rng),
    );
    let current = cost(side);
    for (let step = 0; step < 60 * matches; step++) {
      const s = side[Math.floor(rng() * matches)];
      const p = Math.floor(rng() * n);
      const q = Math.floor(rng() * n);
      if (s[p] === s[q]) continue;
      [s[p], s[q]] = [s[q], s[p]];
      const next = cost(side);
      if (next <= current) current = next;
      else [s[p], s[q]] = [s[q], s[p]];
    }
    if (current < bestCost) {
      bestCost = current;
      best = side;
    }
  }
  if (bestCost >= 10_000) throw new Error("Couldn't separate every player in the pool");

  const ids = shuffled(pool.players, rng);
  return best.map((s, i) => ({
    stage: "ladder" as const,
    number: i + 1,
    pool: pool.rank,
    matches: [
      { court: pool.court, teamA: ids.filter((_, p) => s[p]), teamB: ids.filter((_, p) => !s[p]) },
    ],
    byes: [],
    seed,
  }));
}
