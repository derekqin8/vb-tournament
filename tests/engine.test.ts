import { describe, expect, it } from "vitest";
import {
  average, byeCounts, byesPerRound, checkIn, courtsUsed, currentWaits, draftLadder, draftRound, draftSession,
  formPools, minLadderMatches, missingPlayers, planDay, rankForPools, rankPool, replayRatings,
  scoreError, substituteMissing, tooManyByes, topPoolEligible,
  DEFAULT_EVENT, type Forfeit, type Player, type Pool, type Round,
} from "../src/engine";

const roster = (n: number, expected = 0): Player[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    status: i < n - expected ? "checked_in" : "expected",
    byeCredit: 0,
  }));
const onCourt = (r: Round) => r.matches.flatMap((m) => [...m.teamA, ...m.teamB]);
const base = { nets: 3, teamSize: 4, stage: "session1" as const, seed: 42, restarts: 2 };

/** Scores every match with a made-up but valid result. */
function play(rounds: Round[], seed = 1): Round[] {
  let x = seed;
  return rounds.map((r) => ({
    ...r,
    matches: r.matches.map((m) => {
      x = (x * 1103515245 + 12345) % 2147483648;
      const lo = x % 20;
      return { ...m, score: (x >> 8) % 2 ? { a: 21, b: lo } : { a: lo, b: 21 } };
    }),
  }));
}

describe("planning", () => {
  it.each([[26, 3, 3, 2], [36, 4, 4, 4], [17, 2, 2, 1], [36, 2, 2, 20]])(
    "%i players on %i nets", (p, nets, courts, byes) => {
      expect(courtsUsed(p, nets, 4)).toBe(courts);
      expect(byesPerRound(p, nets, 4)).toBe(byes);
    });
  it("warns when over a third sit out", () => {
    expect(tooManyByes(36, 2, 4)).toBe(true);
    expect(tooManyByes(26, 3, 4)).toBe(false);
    expect(tooManyByes(36, 4, 3)).toBe(false);
  });
  it("knows the minimum ladder", () => {
    expect([2, 3, 4, 6].map(minLadderMatches)).toEqual([2, 3, 3, 4]);
  });
  it.each([
    [180, 20, false, null], [180, 15, true, [3, 2, 3]],
    [300, 20, true, [4, 4, 3]], [420, 20, true, [6, 5, 5]],
  ])("plans %i minutes with a %i minute cap", (totalMinutes, timeCapMinutes, fits, split) => {
    const p = planDay({ totalMinutes, timeCapMinutes, breakMinutes: 20, changeoverMinutes: 5, teamSize: 4 });
    expect(p.fits).toBe(fits);
    if (split) expect([p.session1, p.session2, p.ladder]).toEqual(split);
  });
});

describe("scores", () => {
  it.each([[21, 19], [21, 0], [22, 20], [24, 22], [25, 23], [25, 24], [19, 21]])("accepts %i-%i", (a, b) => {
    expect(scoreError({ a, b })).toBeNull();
  });
  it.each([[21, 20], [18, 12], [24, 23]])("needs the time flag for %i-%i", (a, b) => {
    expect(scoreError({ a, b })).not.toBeNull();
    expect(scoreError({ a, b, timeExpired: true })).toBeNull();
  });
  it.each([[15, 15], [25, 20], [26, 24], [23, 20], [-1, 21], [21, 1.5]])("rejects %i-%i", (a, b) => {
    expect(scoreError({ a, b, timeExpired: true })).not.toBeNull();
  });
});

describe("drafting across all sizes", () => {
  const cases: [number, number, number][] = [];
  for (let p = 17; p <= 36; p++)
    for (const nets of [2, 3, 4])
      for (const size of [2, 3, 4, 5, 6]) if (courtsUsed(p, nets, size)) cases.push([p, nets, size]);

  it.each(cases)("%i players, %i nets, %iv", (p, nets, teamSize) => {
    const players = roster(p);
    const rounds = draftSession({ ...base, players, history: [], nets, teamSize, restarts: 1 }, 6);
    expect(rounds).toHaveLength(6);
    rounds.forEach((r, i) => {
      const everyone = [...onCourt(r), ...r.byes.map((b) => b.playerId)];
      expect(everyone).toHaveLength(p);
      expect(new Set(everyone).size).toBe(p);
      for (const m of r.matches) {
        expect(m.teamA).toHaveLength(teamSize);
        expect(m.teamB).toHaveLength(teamSize);
      }
      const byes = [...byeCounts(players, rounds.slice(0, i + 1)).values()];
      expect(Math.max(...byes) - Math.min(...byes)).toBeLessThanOrEqual(1);
      const longest = Math.ceil(p / onCourt(r).length) - 1;
      expect(Math.max(0, ...currentWaits(rounds.slice(0, i + 1)).values())).toBeLessThanOrEqual(longest);
    });
  });
});

describe("drafting", () => {
  it("gives everyone the same number of session games in the default event", () => {
    const { players, nets, teamSize, rounds } = DEFAULT_EVENT;
    const drafted = draftSession(
      { ...base, nets, teamSize, players: roster(players), history: [] }, rounds.session1 + rounds.session2);
    const games = new Map<string, number>();
    for (const id of drafted.flatMap(onCourt)) games.set(id, (games.get(id) ?? 0) + 1);
    expect(games.size).toBe(players);
    expect(new Set(games.values())).toEqual(new Set([6]));
    expect(rounds.ladder).toBeGreaterThanOrEqual(minLadderMatches(teamSize));
  });
  it("is reproducible from the seed", () => {
    const o = { ...base, players: roster(26), history: [] };
    expect(draftSession(o, 4)).toEqual(draftSession(o, 4));
    expect(draftSession({ ...o, seed: 43 }, 4)).not.toEqual(draftSession(o, 4));
  });
  it("avoids sitting anyone twice in a row when possible", () => {
    for (let seed = 0; seed < 20; seed++) {
      const rounds = draftSession({ ...base, seed, restarts: 1, players: roster(26), history: [] }, 15);
      for (let i = 1; i < rounds.length; i++) {
        const before = rounds[i - 1].byes.map((b) => b.playerId);
        expect(rounds[i].byes.some((b) => before.includes(b.playerId))).toBe(false);
      }
    }
  });
  it("keeps repeat teammates rare", () => {
    const rounds = draftSession({ ...base, restarts: 10, players: roster(26), history: [] }, 4);
    const seen = new Map<string, number>();
    for (const m of rounds.flatMap((r) => r.matches))
      for (const t of [m.teamA, m.teamB])
        for (const x of t) for (const y of t) if (x < y) seen.set(x + y, (seen.get(x + y) ?? 0) + 1);
    expect(Math.max(...seen.values())).toBeLessThanOrEqual(2);
    expect([...seen.values()].filter((c) => c > 1).length).toBeLessThanOrEqual(5);
  });
  it("balances session 2 teams by rating", () => {
    const players = roster(24);
    const ratings = new Map(players.map((p, i) => [p.id, 900 + i * 10]));
    const r = draftRound({ ...base, stage: "session2", number: 1, players, history: [], ratings })!;
    for (const m of r.matches) {
      expect(Math.abs(average(m.teamA, ratings) - average(m.teamB, ratings))).toBeLessThan(15);
    }
  });
});

describe("check-in", () => {
  it("never plays an expected player while a checked-in player sits out", () => {
    for (let expected = 0; expected <= 26; expected++) {
      const players = roster(26, expected);
      const r = draftRound({ ...base, number: 1, players, history: [] })!;
      const waiting = missingPlayers(r, players).length;
      expect(waiting).toBe(Math.max(0, expected - 2));
      if (waiting) expect(r.byes.every((b) => b.reason === "not_checked_in")).toBe(true);
    }
  });
  it("redraws with fewer courts: 21 of 26 here", () => {
    const players = roster(26, 5);
    const r = draftRound({ ...base, number: 1, players, history: [], checkedInOnly: true })!;
    expect(r.matches).toHaveLength(2);
    expect(r.byes).toHaveLength(5);
    expect(missingPlayers(r, players)).toEqual([]);
  });
  it("waits when there aren't two teams", () => {
    expect(draftRound({ ...base, number: 1, players: roster(26, 19), history: [], checkedInOnly: true })).toBeNull();
  });
  it("leaves out away and withdrawn players", () => {
    const players = roster(26).map((p, i): Player =>
      i === 0 ? { ...p, status: "away" } : i === 1 ? { ...p, status: "withdrawn" } : p);
    const r = draftRound({ ...base, number: 1, players, history: [] })!;
    expect(onCourt(r)).not.toContain("p0");
    expect(onCourt(r)).not.toContain("p1");
    expect(r.byes).toEqual([]);
  });
  it("credits a late arrival with the median byes", () => {
    const players = roster(27, 1);
    const history = draftSession({ ...base, players, history: [], checkedInOnly: true }, 13);
    const after = checkIn(players, "p26", history);
    expect(after.find((p) => p.id === "p26")).toEqual({ id: "p26", status: "checked_in", byeCredit: 1 });
  });
  it("replaces missing players from the bench, most byes first", () => {
    const players = roster(26);
    players[0].byeCredit = 5;
    const r = draftRound({ ...base, number: 1, players, history: [] })!;
    const missing = onCourt(r).filter((id) => id !== "p0").slice(0, 3);
    const now = players.map((p): Player => (missing.includes(p.id) ? { ...p, status: "away" } : p));
    const bench = r.byes.map((b) => b.playerId);
    const out = substituteMissing(r, missing, now, []);
    expect(out.forfeits.map((f) => f.substitute).sort()).toEqual([...bench].sort());
    expect(out.unfilled).toEqual([missing[2]]);
    expect(new Set(onCourt(out.round)).size).toBe(24);
    expect(onCourt(out.round)).not.toContain(missing[0]);
    // Neither the forfeit nor the lost bye counts as a fair-share bye.
    expect(byeCounts(roster(26), [out.round]).get(missing[0])).toBe(0);
    expect(onCourt(r)).toContain(missing[0]);
  });
  it("prefers the bench player who has sat out most", () => {
    const players = roster(26);
    const r = draftRound({ ...base, number: 1, players, history: [] })!;
    const [x, y] = r.byes.map((b) => b.playerId);
    const uneven = players.map((p) => (p.id === y ? { ...p, byeCredit: 2 } : p));
    const out = substituteMissing(r, [onCourt(r)[0]], uneven, []);
    expect(out.forfeits[0].substitute).toBe(y);
    expect(out.round.byes.map((b) => b.playerId)).toContain(x);
  });
});

describe("ratings", () => {
  const players = roster(26);
  const ids = players.map((p) => p.id);
  const rounds = play(draftSession({ ...base, players, history: [] }, 4));

  it("matches a hand-worked example", () => {
    const m = { court: 1, teamA: ["a"], teamB: ["b"], score: { a: 21, b: 11 } };
    const r = replayRatings(["a", "b"], [{ stage: "session1", number: 1, matches: [m], byes: [], seed: 0 }]);
    expect(r.get("a")).toBeCloseTo(1024); // 32 x 1.5 x 0.5
    expect(r.get("b")).toBeCloseTo(976);
  });
  it("neither creates nor destroys points", () => {
    expect([...replayRatings(ids, rounds).values()].reduce((a, b) => a + b)).toBeCloseTo(26_000);
  });
  it("ignores match order within a round", () => {
    const flipped = rounds.map((r) => ({ ...r, matches: [...r.matches].reverse() }));
    expect(replayRatings(ids, flipped)).toEqual(replayRatings(ids, rounds));
  });
  it("gives a corrected score the same result as entering it correctly", () => {
    const wrong = structuredClone(rounds);
    const right = wrong[1].matches[0].score!;
    wrong[1].matches[0].score = { a: right.b, b: right.a };
    expect(replayRatings(ids, wrong)).not.toEqual(replayRatings(ids, rounds));
    wrong[1].matches[0].score = right;
    expect(replayRatings(ids, wrong)).toEqual(replayRatings(ids, rounds));
  });
  it("ignores voided matches", () => {
    const voided = rounds.map((r) => ({ ...r, matches: r.matches.map((m) => ({ ...m, voided: true })) }));
    expect(new Set(replayRatings(ids, voided).values())).toEqual(new Set([1000]));
  });
});

describe("ladder", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
  const pool = (n: number): Pool => ({ rank: 1, court: 1, players: ids(n) });

  it.each([[26, 3, [8, 9, 9]], [36, 4, [8, 9, 9, 10]], [17, 2, [8, 9]], [15, 3, [15]]])(
    "splits %i players on %i nets", (n, nets, sizes) => {
      const pools = formPools(ids(n), nets, 4);
      expect(pools.map((p) => p.players.length)).toEqual(sizes);
      expect(pools.flatMap((p) => p.players)).toEqual(ids(n));
    });
  it("keeps players with too few rounds out of the top pool", () => {
    const eligible = new Set(ids(26).filter((id) => id !== "p2"));
    const [top, second] = formPools(ids(26), 3, 4, eligible);
    expect(top.players).not.toContain("p2");
    expect(top.players).toContain("p8");
    expect(second.players[0]).toBe("p2");
    expect(formPools(ids(26), 3, 4, new Set(["p20"]))[0].players).toEqual([...ids(7), "p20"]);
  });
  it("requires half the session rounds", () => {
    const players = roster(25, 1);
    const early = play(draftSession({ ...base, players, history: [], checkedInOnly: true }, 4));
    const late = players.map((p): Player => ({ ...p, status: "checked_in" }));
    const rest = play(draftSession({ ...base, players: late, history: early }, 3, 5));
    expect(topPoolEligible(late.map((p) => p.id), [...early, ...rest]).has("p24")).toBe(false);
    expect(topPoolEligible(["p0"], [...early, ...rest]).has("p0")).toBe(true);
  });
  it.each([2, 3, 4, 5, 6])("separates every pair at %iv", (size) => {
    for (let extra = 0; extra < 3; extra++) {
      for (let seed = 0; seed < 25; seed++) {
        const rounds = draftLadder(pool(2 * size), minLadderMatches(size) + extra, size, seed);
        const codes = ids(2 * size).map((id) => rounds.map((r) => +r.matches[0].teamA.includes(id)).join(""));
        expect(new Set(codes).size).toBe(2 * size);
      }
    }
  });
  it("always gives exactly one 3-0 player at 4v4 over three matches", () => {
    for (let seed = 0; seed < 25; seed++) {
      const drawn = draftLadder(pool(8), 3, 4, seed);
      for (let outcome = 0; outcome < 8; outcome++) {
        const rounds = drawn.map((r, i) => ({
          ...r,
          matches: r.matches.map((m) => ({ ...m, score: outcome & (1 << i) ? { a: 21, b: 10 } : { a: 10, b: 21 } })),
        }));
        const s = rankPool(pool(8), rounds, [], new Map());
        expect(s.filter((x) => x.record.wins === 3)).toHaveLength(1);
        expect(s[0].record.wins).toBe(3);
        expect(s[1].place).toBe(2);
      }
    }
  });
  it("refuses a ladder that is too short", () => {
    expect(() => draftLadder(pool(8), 2, 4, 1)).toThrow();
  });
  it("rotates byes and keeps the pool's court in larger pools", () => {
    const p: Pool = { rank: 2, court: 2, players: ids(9) };
    const rounds = draftLadder(p, 5, 4, 7);
    expect(rounds).toHaveLength(5);
    expect(rounds.every((r) => r.matches.length === 1 && r.matches[0].court === 2 && r.pool === 2)).toBe(true);
    expect(new Set(rounds.flatMap((r) => r.byes.map((b) => b.playerId))).size).toBe(5);
  });
  it("sits out ladder players who have had fewer byes first", () => {
    const sessions = play(draftSession({ ...base, players: roster(26), history: [] }, 8));
    const counts = byeCounts(roster(26), sessions);
    const p: Pool = { rank: 2, court: 2, players: ids(26).slice(8, 17) };
    const sat = draftLadder(p, 1, 4, 7, sessions)[0].byes[0].playerId;
    expect(counts.get(sat)).toBe(Math.min(...p.players.map((id) => counts.get(id)!)));
  });
  it("counts a forfeit as a loss and never ranks the substitute", () => {
    const rounds = play(draftLadder(pool(8), 3, 4, 3));
    const winner = rankPool(pool(8), rounds, [], new Map())[0].playerId;
    const m = rounds[2].matches[0];
    for (const t of [m.teamA, m.teamB]) if (t.includes(winner)) t[t.indexOf(winner)] = "sub";
    const f: Forfeit = { stage: "ladder", round: 3, pool: 1, court: 1, missing: winner, substitute: "sub" };
    const s = rankPool(pool(8), rounds, [f], new Map());
    expect(s.map((x) => x.playerId)).not.toContain("sub");
    expect(s.find((x) => x.playerId === winner)!.record).toMatchObject({ losses: 1, forfeits: 1 });
    m.voided = true;
    const v = rankPool(pool(8), rounds, [f], new Map());
    expect(v.find((x) => x.playerId === winner)!.record.losses).toBe(0);
  });
  it("shares a place when nothing separates players", () => {
    expect(new Set(rankPool(pool(8), [], [], new Map()).map((x) => x.place))).toEqual(new Set([1]));
  });
  it("breaks Elo ties by win percentage", () => {
    const rounds = play(draftSession({ ...base, players: roster(24), history: [] }, 1));
    const m = rounds[0].matches[0];
    const winners = m.score!.a > m.score!.b ? m.teamA : m.teamB;
    const order = rankForPools([...m.teamA, ...m.teamB], rounds, new Map(), 1);
    expect(new Set(order.slice(0, 4))).toEqual(new Set(winners));
  });
});
