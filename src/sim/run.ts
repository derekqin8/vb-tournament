/**
 * Plays many made-up tournaments where each player has a known hidden skill, then checks
 * how often each ranking method finds the best players.
 *
 *   npm run simulate -- [tournaments per scenario]
 */
import {
  avgDiff, computeRecords, createRng, DEFAULT_ELO, draftLadder, draftRound, draftSession, formPools,
  rankForPools, rankPool, replayRatings, shuffled, winPct,
  type EloOptions, type Player, type PlayerId, type Round,
} from "../engine";
import { normal, playMatch } from "./model";

const N = Number(process.argv[2] ?? 2000);

interface Scenario { name: string; players: number; nets: number; plan: [number, number, number]; effect: number }
const S = (name: string, players: number, nets: number, plan: [number, number, number], effect = 0.4): Scenario =>
  ({ name, players, nets, plan, effect });
const SCENARIOS = [
  S("26 players, 3 nets, 5 hours", 26, 3, [4, 4, 3]),
  S("  same, skill matters less", 26, 3, [4, 4, 3], 0.2),
  S("  same, skill matters more", 26, 3, [4, 4, 3], 0.8),
  S("26 players, 3 nets, 3 hours", 26, 3, [3, 2, 3]),
  S("26 players, 3 nets, 7 hours", 26, 3, [6, 5, 5]),
  S("36 players, 4 nets, 5 hours", 36, 4, [4, 4, 3]),
  S("17 players, 2 nets, 5 hours", 17, 2, [4, 4, 3]),
];

type Metric = "elo" | "winPct" | "avgDiff";
interface Method { name: string; elo: EloOptions; metric: Metric }
const elo = (k: number, marginBonus = 0.5): Method =>
  ({ name: `Elo K=${k}${marginBonus ? "" : ", no margin"}`, elo: { k, marginBonus }, metric: "elo" });
const METHODS: Method[] = [
  elo(16), elo(32), elo(64), elo(128), elo(32, 0),
  { name: "Win %, then point diff", elo: DEFAULT_ELO, metric: "winPct" },
  { name: "Average point diff", elo: DEFAULT_ELO, metric: "avgDiff" },
];

const TEAM = 4;
function playTournament(sc: Scenario, method: Method, seed: number) {
  const rng = createRng(seed);
  const ids = Array.from({ length: sc.players }, (_, i) => `p${i}`);
  const skill = new Map(ids.map((id) => [id, normal(rng)]));
  const mean = (team: PlayerId[]) => team.reduce((s, id) => s + skill.get(id)!, 0) / team.length;
  const play = (r: Round): Round => ({
    ...r,
    matches: r.matches.map((m) => ({ ...m, score: playMatch(mean(m.teamA) - mean(m.teamB), sc.effect, rng) })),
  });
  const players: Player[] = ids.map((id) => ({ id, status: "checked_in", byeCredit: 0 }));
  const common = { players, nets: sc.nets, teamSize: TEAM, restarts: 2 };

  // Session 2 teams are balanced on the method's own metric, so each stands alone.
  const metricOf = (rounds: Round[]) => {
    if (method.metric === "elo") return replayRatings(ids, rounds, method.elo);
    const rec = computeRecords(ids, rounds);
    return new Map(ids.map((id) => {
      const r = rec.get(id)!;
      return [id, method.metric === "winPct" ? 1000 + 100 * winPct(r) : 1000 + 10 * avgDiff(r)];
    }));
  };

  let rounds = draftSession({ ...common, history: [], stage: "session1", seed }, sc.plan[0]).map(play);
  for (let i = 0; i < sc.plan[1]; i++) {
    const drafted = draftRound({
      ...common, history: rounds, stage: "session2", number: i + 1, seed: seed + 1000 + i, ratings: metricOf(rounds),
    })!;
    rounds = [...rounds, play(drafted)];
  }
  const pools = formPools(rankForPools(ids, rounds, metricOf(rounds), seed), sc.nets, TEAM);
  const ladder = draftLadder(pools[0], sc.plan[2], TEAM, seed).map(play);
  const champion = rankPool(pools[0], ladder, [], metricOf([...rounds, ...ladder]))[0].playerId;

  // Random order first so a coin-flip baseline would be fair.
  const truth = shuffled(ids, rng).sort((x, y) => skill.get(y)! - skill.get(x)!);
  const top = new Set(pools[0].players);
  return {
    topPool: truth.slice(0, 2 * TEAM).filter((id) => top.has(id)).length / (2 * TEAM),
    bestIn: Number(top.has(truth[0])),
    championBest: Number(champion === truth[0]),
    championTop: Number(truth.slice(0, 5).includes(champion)),
  };
}

const pct = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
  return `${(100 * m).toFixed(1)} ±${((196 * sd) / Math.sqrt(xs.length)).toFixed(1)}`.padStart(14);
};

console.log(`${N} tournaments per row. Percentages with 95% margins.`);
for (const sc of SCENARIOS) {
  const chance = (100 * 2 * TEAM) / sc.players;
  console.log(`\n${sc.name} (rounds ${sc.plan.join("/")}, picking the top pool at random: ${chance.toFixed(0)}%)`);
  console.log("".padEnd(26) + ["true top 8 in", "best player in", "best wins", "top-5 wins"].map((h) => h.padStart(15)).join(""));
  for (const method of METHODS) {
    const res = Array.from({ length: N }, (_, i) => playTournament(sc, method, 1_000_003 * (i + 1)));
    const col = (k: keyof (typeof res)[number]) => " " + pct(res.map((r) => r[k]));
    console.log(method.name.padEnd(26) + col("topPool") + col("bestIn") + col("championBest") + col("championTop"));
  }
}
