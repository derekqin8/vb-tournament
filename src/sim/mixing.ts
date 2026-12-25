/**
 * When everyone shows up: games per player, how many different people each player plays with
 * and against, and how well the event finds the best players.
 *
 *   npm run simulate:mixing -- [events] [players] [nets] [team size] [rounds, e.g. 5/4/3] [draws, e.g. engine,random] [restarts]
 */
import { average, replayRatings, type Round } from "../engine";
import { runEvent, type Draw } from "./event";

const arg = (i: number, fallback: string) => process.argv[i + 2] ?? fallback;
const EVENTS = Number(arg(0, "200"));
const PLAYERS = Number(arg(1, "36"));
const NETS = Number(arg(2, "4"));
const TEAM = Number(arg(3, "3"));
const [S1, S2, LADDER] = arg(4, "5/4/3").split("/").map(Number);
const DRAWS = arg(5, "engine,unbalanced,random").split(",") as Draw[];
const RESTARTS = Number(arg(6, "10"));

const cfg = { players: PLAYERS, nets: NETS, teamSize: TEAM, rounds: [S1, S2, LADDER], restarts: RESTARTS };

/** Average gap between the two teams' ratings in session 2. */
function session2Gap(ids: string[], rounds: Round[]): number {
  const gaps = rounds.flatMap((r, i) => {
    if (r.stage !== "session2") return [];
    const ratings = replayRatings(ids, rounds.slice(0, i));
    return r.matches.map((m) => Math.abs(average(m.teamA, ratings) - average(m.teamB, ratings)));
  });
  return gaps.reduce((a, b) => a + b, 0) / gaps.length;
}

function perPlayer(ids: string[], rounds: Round[]) {
  const withCount = new Map(ids.map((id) => [id, new Map<string, number>()]));
  const against = new Map(ids.map((id) => [id, new Map<string, number>()]));
  const add = (t: typeof against, xs: string[], ys: string[]) => {
    for (const x of xs) for (const y of ys) if (x !== y) t.get(x)!.set(y, (t.get(x)!.get(y) ?? 0) + 1);
  };
  for (const m of rounds.flatMap((r) => r.matches)) {
    add(withCount, m.teamA, m.teamA);
    add(withCount, m.teamB, m.teamB);
    add(against, m.teamA, m.teamB);
    add(against, m.teamB, m.teamA);
  }
  const games = new Map(ids.map((id) => [id, 0]));
  for (const m of rounds.flatMap((r) => r.matches)) {
    for (const id of [...m.teamA, ...m.teamB]) games.set(id, games.get(id)! + 1);
  }
  return ids.map((id) => {
    const w = withCount.get(id)!;
    const a = against.get(id)!;
    return {
      games: games.get(id)!,
      with: w.size,
      against: a.size,
      either: new Set([...w.keys(), ...a.keys()]).size,
      mostMet: Math.max(...[...new Set([...w.keys(), ...a.keys()])].map((x) => (w.get(x) ?? 0) + (a.get(x) ?? 0))),
      mostWith: Math.max(...w.values()),
      mostAgainst: Math.max(...a.values()),
    };
  });
}

console.log(`${PLAYERS} players, ${NETS} nets, ${TEAM}v${TEAM}, rounds ${S1}/${S2}/${LADDER}, ${EVENTS} events. ${PLAYERS - 1} other players.`);
console.log("average [5th percentile - 95th percentile] (lowest-highest) per player");
for (const draw of DRAWS) {
  const events = Array.from({ length: EVENTS }, (_, i) => runEvent(cfg, 7919 * (i + 1), draw));
  console.log(`\n${draw}, finding the best players (95% margins)`);
  for (const k of Object.keys(events[0].quality) as (keyof (typeof events)[number]["quality"])[]) {
    const v = events.map((e) => e.quality[k]);
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / v.length);
    console.log(`  ${k.padEnd(20)}${m.toFixed(2).padStart(6)} ±${((1.96 * sd) / Math.sqrt(v.length)).toFixed(2)}`);
  }
  const gaps = events.map((e) => session2Gap(e.ids, e.sessions));
  console.log(`  session 2 Elo gap   ${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1)}`);
  for (const part of ["sessions", "all"] as const) {
    const rows = events.flatMap((e) => perPlayer(e.ids, e[part]));
    console.log(`\n${draw}, ${part === "all" ? "whole event" : "sessions 1 and 2"}`);
    const spread = new Map<number, number>();
    for (const r of rows) spread.set(r.games, (spread.get(r.games) ?? 0) + 1);
    console.log("  games       " + [...spread].sort((a, b) => a[0] - b[0])
      .map(([g, c]) => `${g}: ${((100 * c) / rows.length).toFixed(1)}%`).join("  "));
    for (const k of ["games", "with", "against", "either", "mostMet", "mostWith", "mostAgainst"] as const) {
      const v = rows.map((r) => r[k]).sort((a, b) => a - b);
      const q = (p: number) => v[Math.floor(p * (v.length - 1))];
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      console.log(`  ${k.padEnd(12)}${mean.toFixed(1).padStart(5)}  [${q(0.05)}-${q(0.95)}]  (${v[0]}-${v.at(-1)})`);
    }
  }
}
