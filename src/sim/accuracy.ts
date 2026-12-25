/**
 * Final standings against true skill rank.
 *
 *   npm run simulate:accuracy -- [events] [players] [nets] [team size] [rounds, e.g. 5/4/3]
 */
import { runEvent, sortingScore } from "./event";

const arg = (i: number, fallback: string) => process.argv[i + 2] ?? fallback;
const n = Number(arg(1, "36"));
const cfg = {
  players: n,
  nets: Number(arg(2, "4")),
  teamSize: Number(arg(3, "3")),
  rounds: arg(4, "5/4/3").split("/").map(Number),
  restarts: 2,
};
const events = Array.from({ length: Number(arg(0, "1000")) }, (_, i) => runEvent(cfg, 7919 * (i + 1)));

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const margin = (v: number[]) => {
  const m = mean(v);
  return 1.96 * Math.sqrt(mean(v.map((x) => (x - m) ** 2)) / v.length);
};
const show = (v: number[], digits: number) => `${mean(v).toFixed(digits)} ±${margin(v).toFixed(digits)}`.padStart(14);

console.log(`\n${n} players, ${cfg.nets} nets, ${cfg.teamSize}v${cfg.teamSize}, rounds ${cfg.rounds.join("/")}, ${events.length} events`);
console.log("order".padEnd(15) + ["sorting score", "places off", "within 3 %", "within 5 %", "off by 10+ %", "right half %", "top 5 kept %"].map((h) => h.padStart(14)).join(""));
for (const k of ["afterSessions", "placings", "finalElo"] as const) {
  // One value per event, since placings within an event aren't independent.
  const per = events.map((e) => {
    const order = e.orders[k];
    const off = order.map((id, i) => Math.abs(i + 1 - e.trueRank.get(id)!));
    const share = (f: (d: number, i: number) => boolean) => (100 * off.filter(f).length) / n;
    return {
      score: sortingScore(order, e.trueRank),
      off: mean(off),
      in3: share((d) => d <= 3),
      in5: share((d) => d <= 5),
      far: share((d) => d >= 10),
      half: share((_, i) => i < n / 2 === e.trueRank.get(order[i])! <= n / 2),
      top5: 20 * order.slice(0, 5).filter((id) => e.trueRank.get(id)! <= 5).length,
    };
  });
  const col = (f: keyof (typeof per)[number], d: number) => show(per.map((p) => p[f]), d);
  console.log(k.padEnd(15) + col("score", 3) + col("off", 2) + col("in3", 1) + col("in5", 1) + col("far", 1) + col("half", 1) + col("top5", 1));
}

console.log("true rank -> final place: average, middle 80%");
for (const r of [1, 2, 3, 5, 10, 18, 27, 34, 36].filter((x) => x <= n)) {
  const v = events
    .map((e) => e.orders.placings.findIndex((id) => e.trueRank.get(id) === r) + 1)
    .sort((a, b) => a - b);
  console.log(`  ${`${r}`.padStart(2)} -> ${mean(v).toFixed(1).padStart(4)}, ${v[Math.floor(0.1 * v.length)]}-${v[Math.floor(0.9 * v.length)]}`);
}
