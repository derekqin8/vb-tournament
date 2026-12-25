/**
 * Match lengths compared for the default event: accuracy, playing time and waiting.
 *
 *   npm run simulate:formats -- [events] [skill effect, e.g. 0.4] [format numbers, e.g. 0,1]
 */
import { DEFAULT_EVENT } from "../engine";
import { runEvent, sortingScore } from "./event";
import type { MatchLength } from "./model";

const FORMATS: { name: string; match: MatchLength; minutes: number; rounds: number[] }[] = [
  { name: "to 21, 20 min", match: { target: 21, cap: 25, maxRallies: 43 }, minutes: 20, rounds: [5, 4, 3] },
  { name: "to 21, 15 min", match: { target: 21, cap: 25, maxRallies: 32 }, minutes: 15, rounds: [6, 6, 3] },
  { name: "to 15, 12 min", match: { target: 15, cap: 17, maxRallies: 26 }, minutes: 12, rounds: [6, 6, 5] },
  { name: "to 15, short day", match: { target: 15, cap: 17, maxRallies: 26 }, minutes: 12, rounds: [5, 4, 3] },
];

const EVENTS = Number(process.argv[2] ?? 1000);
const EFFECT = Number(process.argv[3] ?? 0.4);
const PICK = (process.argv[4] ?? FORMATS.map((_, i) => i).join(",")).split(",").map(Number);
const { players, nets, teamSize, changeoverMinutes, breakMinutes } = DEFAULT_EVENT;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const show = (v: number[], d: number) => {
  const m = mean(v);
  return `${m.toFixed(d)} ±${(1.96 * Math.sqrt(mean(v.map((x) => (x - m) ** 2)) / v.length)).toFixed(d)}`;
};

for (const i of PICK) {
  const f = FORMATS[i];
  const slot = f.minutes + changeoverMinutes;
  const cfg = { players, nets, teamSize, rounds: f.rounds, restarts: 2, match: f.match, effect: EFFECT };
  const stats = Array.from({ length: EVENTS }, (_, n) => {
    const e = runEvent(cfg, 7919 * (n + 1));
    const [champion] = e.orders.placings;
    const games = new Map(e.ids.map((id) => [id, 0]));
    const points = new Map(e.ids.map((id) => [id, 0]));
    const met = new Map(e.ids.map((id) => [id, new Set<string>()]));
    let timed = 0;
    let matches = 0;
    let sessionStreak = 0;
    let streak = 0;
    const waiting = new Map(e.ids.map((id) => [id, 0]));
    for (const r of e.all) {
      for (const b of r.byes) {
        waiting.set(b.playerId, waiting.get(b.playerId)! + 1);
        streak = Math.max(streak, waiting.get(b.playerId)!);
        if (r.stage !== "ladder") sessionStreak = streak;
      }
      for (const m of r.matches) {
        matches++;
        if (m.score!.timeExpired) timed++;
        const all = [...m.teamA, ...m.teamB];
        for (const id of all) {
          waiting.set(id, 0);
          games.set(id, games.get(id)! + 1);
          points.set(id, points.get(id)! + m.score!.a + m.score!.b);
          for (const other of all) if (other !== id) met.get(id)!.add(other);
        }
      }
    }
    return {
      bestWins: 100 * Number(e.trueRank.get(champion) === 1),
      top5Wins: 100 * Number(e.trueRank.get(champion)! <= 5),
      bestInTop: 100 * Number([...e.trueRank].some(([id, r]) => r === 1 && e.orders.placings.indexOf(id) < 2 * teamSize)),
      sorting: sortingScore(e.orders.placings, e.trueRank),
      off: mean(e.orders.placings.map((id, k) => Math.abs(k + 1 - e.trueRank.get(id)!))),
      minGames: Math.min(...games.values()),
      maxGames: Math.max(...games.values()),
      avgGames: mean([...games.values()]),
      rallies: mean([...points.values()]),
      met: mean([...met.values()].map((s) => s.size)),
      timed: (100 * timed) / matches,
      sessionStreak,
      streak,
    };
  });
  const col = (k: keyof (typeof stats)[number]) => stats.map((s) => s[k]);
  const rounds = f.rounds.reduce((a, b) => a + b, 0);
  console.log(`${f.name}, ${f.rounds.join("/")}, skill effect ${EFFECT}: ${rounds * slot + breakMinutes} min`);
  console.log(`  best wins ${show(col("bestWins"), 1)}%  top-5 wins ${show(col("top5Wins"), 1)}%  best in top pool ${show(col("bestInTop"), 1)}%  sorting ${show(col("sorting"), 3)}  places off ${show(col("off"), 2)}`);
  console.log(`  games ${Math.min(...col("minGames"))}-${Math.max(...col("maxGames"))} (avg ${mean(col("avgGames")).toFixed(1)})  rallies/player ${mean(col("rallies")).toFixed(0)}  met ${mean(col("met")).toFixed(1)}  ended on time ${mean(col("timed")).toFixed(0)}%  longest wait: sessions ${Math.max(...col("sessionStreak")) * slot} min, day ${Math.max(...col("streak")) * slot} min`);
}
