import {
  createRng, draftLadder, draftRound, draftSession, formPools, rankForPools, rankPool,
  replayRatings, shuffled, type Player, type Round,
} from "../engine";
import { normal, playMatch, type MatchLength } from "./model";

export interface EventConfig {
  players: number;
  nets: number;
  teamSize: number;
  /** Session 1, session 2, ladder. */
  rounds: number[];
  restarts: number;
  match?: MatchLength;
  /** How much a gap in average team skill tilts each rally. */
  effect?: number;
}

export type Draw = "engine" | "unbalanced" | "random";

/** Spearman rank correlation: 1 is a perfect sort, 0 is random. */
export function sortingScore(order: string[], trueRank: Map<string, number>): number {
  const n = order.length;
  const d2 = order.reduce((sum, id, i) => sum + (i + 1 - trueRank.get(id)!) ** 2, 0);
  return 1 - (6 * d2) / (n * (n ** 2 - 1));
}

/** Plays a whole event with the real engine and made-up players. */
export function runEvent(cfg: EventConfig, seed: number, draw: Draw = "engine") {
  const { players: PLAYERS, nets: NETS, teamSize: TEAM, rounds: [S1, S2, LADDER], restarts, match, effect = 0.4 } = cfg;
  const ids = Array.from({ length: PLAYERS }, (_, i) => `p${i}`);
  const players: Player[] = ids.map((id) => ({ id, status: "checked_in", byeCredit: 0 }));
  const rng = createRng(seed);
  const skill = new Map(ids.map((id) => [id, normal(rng)]));
  const mean = (team: string[]) => team.reduce((s, id) => s + skill.get(id)!, 0) / team.length;
  const play = (r: Round): Round => ({
    ...r,
    matches: r.matches.map((m) => {
      const pool = draw === "random" ? shuffled([...m.teamA, ...m.teamB], rng) : null;
      const teamA = pool ? pool.slice(0, TEAM) : m.teamA;
      const teamB = pool ? pool.slice(TEAM) : m.teamB;
      return { ...m, teamA, teamB, score: playMatch(mean(teamA) - mean(teamB), effect, rng, match) };
    }),
  });
  /** Same sit-outs as the engine, but anyone lands on any court. */
  const scramble = (r: Round): Round => {
    if (draw !== "random") return r;
    const all = shuffled(r.matches.flatMap((m) => [...m.teamA, ...m.teamB]), rng);
    return { ...r, matches: r.matches.map((m, i) => ({
      ...m,
      teamA: all.slice(i * 2 * TEAM, i * 2 * TEAM + TEAM),
      teamB: all.slice(i * 2 * TEAM + TEAM, (i + 1) * 2 * TEAM),
    })) };
  };
  const common = { players, nets: NETS, teamSize: TEAM, restarts };
  let rounds = draftSession({ ...common, history: [], stage: "session1", seed }, S1).map((r) => play(scramble(r)));
  for (let i = 0; i < S2; i++) {
    rounds = [...rounds, play(scramble(draftRound({
      ...common, history: rounds, stage: "session2", number: i + 1, seed: seed + 99 + i,
      ...(draw === "engine" ? { ratings: replayRatings(ids, rounds) } : {}),
    })!))];
  }
  const ranked = rankForPools(ids, rounds, replayRatings(ids, rounds), seed);
  const pools = formPools(ranked, NETS, TEAM);
  const ladder = pools.flatMap((p) => draftLadder(p, LADDER, TEAM, seed, rounds).map((r) => ({
    ...r,
    matches: r.matches.map((m) => ({
      ...m, score: playMatch(mean(m.teamA) - mean(m.teamB), effect, rng, match),
    })),
  })));
  const all = [...rounds, ...ladder];
  const finalRatings = replayRatings(ids, all);
  /** Everyone in pool 1, then pool 2, and so on. */
  const placings = pools.flatMap((p) => rankPool(p, ladder, [], finalRatings).map((x) => x.playerId));
  const champion = placings[0];
  const truth = [...ids].sort((x, y) => skill.get(y)! - skill.get(x)!);
  const trueRank = new Map(truth.map((id, i) => [id, i + 1]));
  return {
    ids,
    sessions: rounds,
    all,
    trueRank,
    orders: {
      afterSessions: ranked,
      placings,
      finalElo: rankForPools(ids, all, finalRatings, seed),
    },
    quality: {
      "best in top pool %": 100 * Number(pools[0].players.includes(truth[0])),
      "best wins %": 100 * Number(champion === truth[0]),
      "top-5 player wins %": 100 * Number(trueRank.get(champion)! <= 5),
      "champion true rank": trueRank.get(champion)!,
      "sorting score": sortingScore(ranked, trueRank),
    },
  };
}
