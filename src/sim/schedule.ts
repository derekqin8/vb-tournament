/**
 * Playing-time fairness when everyone shows up: games per player and consecutive rounds off.
 *
 *   npm run simulate:schedule -- [events per combination] [team sizes, e.g. 4,6] [players] [rounds, e.g. 5/4/3]
 */
import {
  courtsUsed, createRng, draftLadder, draftRound, draftSession, formPools, planDay,
  rankForPools, replayRatings, type Player, type Round,
} from "../engine";

const EVENTS = Number(process.argv[2] ?? 30);
const SIZES = (process.argv[3] ?? "2,3,4,6").split(",").map(Number);
const ONLY_PLAYERS = Number(process.argv[4] ?? 0);
const ROUNDS = process.argv[5]?.split("/").map(Number);

/** Rounds in time order; ladder pools play side by side, so their nth matches share a slot. */
function measure(ids: string[], slots: Round[][]) {
  const games = new Map(ids.map((id) => [id, 0]));
  const streak = new Map(ids.map((id) => [id, 0]));
  let worst = 0;
  for (const slot of slots) {
    const on = new Set(slot.flatMap((r) => r.matches.flatMap((m) => [...m.teamA, ...m.teamB])));
    for (const id of ids) {
      if (on.has(id)) {
        games.set(id, games.get(id)! + 1);
        streak.set(id, 0);
      } else {
        streak.set(id, streak.get(id)! + 1);
        worst = Math.max(worst, streak.get(id)!);
      }
    }
  }
  const g = [...games.values()];
  return { min: Math.min(...g), max: Math.max(...g), streak: worst };
}

function runEvent(n: number, nets: number, teamSize: number, seed: number) {
  const plan = ROUNDS
    ? { session1: ROUNDS[0], session2: ROUNDS[1], ladder: ROUNDS[2] }
    : planDay({ totalMinutes: 300, breakMinutes: 20, timeCapMinutes: 20, changeoverMinutes: 5, teamSize });
  const rng = createRng(seed);
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const players: Player[] = ids.map((id) => ({ id, status: "checked_in", byeCredit: 0 }));
  const play = (r: Round): Round => ({
    ...r,
    matches: r.matches.map((m) => {
      const lo = Math.floor(rng() * 20);
      return { ...m, score: rng() < 0.5 ? { a: 21, b: lo } : { a: lo, b: 21 } };
    }),
  });
  const common = { players, nets, teamSize, restarts: 1 };
  let rounds = draftSession({ ...common, history: [], stage: "session1", seed }, plan.session1).map(play);
  for (let i = 0; i < plan.session2; i++) {
    rounds = [...rounds, play(draftRound({
      ...common, history: rounds, stage: "session2", number: i + 1, seed: seed + 99 + i,
      ratings: replayRatings(ids, rounds),
    })!)];
  }
  const pools = formPools(rankForPools(ids, rounds, replayRatings(ids, rounds), seed), nets, teamSize);
  const ladder = pools.map((p) => draftLadder(p, plan.ladder, teamSize, seed, rounds));
  const ladderSlots = Array.from({ length: plan.ladder }, (_, i) => ladder.map((d) => d[i]));
  const sessionSlots = rounds.map((r) => [r]);
  return {
    plan,
    sessions: measure(ids, sessionSlots),
    event: measure(ids, [...sessionSlots, ...ladderSlots]),
  };
}

type M = ReturnType<typeof measure>;
/** Worst event seen: the widest gap in games, its range, and the longest run of rounds off. */
const worst = (ms: M[]) => {
  const w = ms.reduce((a, b) => (b.max - b.min > a.max - a.min ? b : a));
  return `${w.min === w.max ? w.min : `${w.min}-${w.max}`} /${Math.max(...ms.map((m) => m.streak))}`;
};

console.log(`Worst of ${EVENTS} events. "games per player / longest run of rounds off".`);
for (const teamSize of SIZES) {
  let header = false;
  for (let n = 17; n <= 36; n++) {
    if (ONLY_PLAYERS && n !== ONLY_PLAYERS) continue;
    for (const nets of [2, 3, 4]) {
      const courts = courtsUsed(n, nets, teamSize);
      if (courts < nets) continue; // same as a row with fewer nets, or one court
      const rs = Array.from({ length: EVENTS }, (_, i) => runEvent(n, nets, teamSize, 7919 * (i + 1)));
      if (!header) {
        const p = rs[0].plan;
        console.log(`\n${teamSize}v${teamSize}, rounds ${p.session1}/${p.session2}/${p.ladder}\nplayers nets off/round  best-streak  sessions   full event`);
        header = true;
      }
      const playing = courts * 2 * teamSize;
      console.log(
        `${n}`.padStart(7) + `${nets}`.padStart(5) + `${n - playing}`.padStart(10) +
        `${Math.ceil(n / playing) - 1}`.padStart(13) +
        [rs.map((r) => r.sessions), rs.map((r) => r.event)]
          .map((m) => worst(m).padStart(12)).join(""),
      );
    }
  }
}
