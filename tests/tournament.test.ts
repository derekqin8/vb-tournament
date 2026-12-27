import { describe, expect, it } from "vitest";
import { applyCommand, currentRatings, nextDraft, onCourt, poolsOutOfDate, poolStandings, proposeSubs, sessionRounds, settingsSchema, subCandidates, type Command } from "../src/tournament/commands";
import { newTournament, type LiveRound, type TournamentState } from "../src/tournament/state";
import { clockAfter, expectedTime } from "../src/tournament/times";

const run = (s: TournamentState, ...cs: Command[]) => cs.reduce((x, c) => applyCommand(x, c, 1000), s);
const names = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `Player ${from + i + 1}`);

/** A tournament with `n` players, the first `here` checked in. */
function setup(n = 36, here = n): TournamentState {
  let s = run(newTournament(7), { type: "addPlayers", names: names(n) }, { type: "openCheckIn" });
  for (const p of s.players.slice(0, here)) s = run(s, { type: "setStatus", playerId: p.id, status: "checked_in" });
  return s;
}
const start = (s: TournamentState): TournamentState => {
  const r = nextDraft(s)!;
  const subs = proposeSubs(s, r).forfeits.map(({ missing, substitute }) => ({ missing, substitute }));
  return run(s, { type: "startRound", roundId: r.id, rev: r.rev, subs });
};
const scoreRound = (s: TournamentState, r: LiveRound) =>
  r.matches.reduce((x, m) => run(x, {
    type: "score", roundId: r.id, court: m.court, timeExpired: false,
    ...((r.number + m.court) % 2 ? { a: 21, b: 12 } : { a: 15, b: 21 }),
  }), s);
const active = (s: TournamentState) => s.rounds.filter((r) => r.status === "active");
function playSessions(s: TournamentState): TournamentState {
  while (s.stage === "session1" || s.stage === "session2") {
    s = start(s);
    s = scoreRound(s, active(s)[0]);
  }
  return s;
}
function playLadder(s: TournamentState): TournamentState {
  while (active(s).length) s = scoreRound(s, active(s)[0]);
  return s;
}
const check = (s: TournamentState) => {
  for (const r of s.rounds) {
    const all = [...onCourt(r), ...r.byes.map((b) => b.playerId)];
    expect(new Set(all).size).toBe(all.length);
    for (const m of r.matches) expect([m.teamA.length, m.teamB.length]).toEqual([s.settings.teamSize, s.settings.teamSize]);
  }
};

describe("a full event", () => {
  it("runs from setup to a champion", () => {
    let s = run(setup(), { type: "startSession1" });
    expect(s.rounds).toHaveLength(5);
    s = playSessions(s);
    expect(s.stage).toBe("pool_review");
    expect(sessionRounds(s)).toHaveLength(9);
    expect(s.pools.map((p) => p.players.length)).toEqual([6, 10, 10, 10]);
    s = run(s, { type: "startLadder" });
    expect(active(s)).toHaveLength(4);
    s = playLadder(s);
    expect(s.rounds).toHaveLength(9 + 12);
    s = run(s, { type: "finish" });
    expect(s.stage).toBe("complete");
    expect(poolStandings(s, s.pools[0])[0].place).toBe(1);
    check(s);
  });
  it("works at other sizes", () => {
    for (const [n, nets, teamSize] of [[17, 2, 4], [26, 3, 4], [13, 1, 6], [36, 4, 2]]) {
      let s = setup(n);
      s = run(s, { type: "updateSettings", settings: { ...s.settings, nets, teamSize, rounds: { session1: 2, session2: 2, ladder: 4 } } });
      s = playLadder(run(playSessions(run(s, { type: "startSession1" })), { type: "startLadder" }));
      expect(run(s, { type: "finish" }).stage).toBe("complete");
      check(s);
    }
  });
  it("doesn't change the state it was given", () => {
    const s = setup();
    const copy = structuredClone(s);
    run(s, { type: "startSession1" });
    expect(s).toEqual(copy);
  });
});

describe("check-in during sessions", () => {
  it("keeps the next draw but uses arrivals after that", () => {
    const s = run(setup(36, 30), { type: "startSession1" });
    const late = s.players[35].id;
    const t = run(s, { type: "setStatus", playerId: late, status: "checked_in" });
    expect(nextDraft(t)).toEqual(nextDraft(s));
    const round2 = t.rounds[1];
    expect(round2.byes.filter((b) => b.reason === "not_checked_in").map((b) => b.playerId)).not.toContain(late);
  });
  it("leaves later rounds alone when everyone turns up", () => {
    const s = run(setup(), { type: "startSession1" });
    expect(start(s).rounds.slice(1)).toEqual(s.rounds.slice(1));
  });
  it("needs agreement to the exact substitutions", () => {
    let s = run(setup(), { type: "startSession1" });
    const r = nextDraft(s)!;
    const missing = r.matches[0].teamA[0];
    s = run(s, { type: "setStatus", playerId: missing, status: "away" });
    const go = (subs: { missing: string; substitute: string }[]): Command => ({ type: "startRound", roundId: r.id, rev: r.rev, subs });
    expect(() => run(s, go([]))).toThrow("substitutions changed");
    const [f] = proposeSubs(s, nextDraft(s)!).forfeits;
    const t = run(s, go([{ missing, substitute: f.substitute }]));
    expect(onCourt(active(t)[0])).toContain(f.substitute);
    expect(onCourt(active(t)[0])).not.toContain(missing);
    expect(t.rounds.filter((x) => x.status === "draft").every((x) => !onCourt(x).includes(missing))).toBe(true);
    check(t);
  });
  it("marks no-shows away and lets someone new step in", () => {
    let s = run(setup(26, 24), { type: "updateSettings", settings: { ...setup().settings, teamSize: 4, nets: 3 } }, { type: "startSession1" });
    const r = nextDraft(s)!;
    s = run(s, { type: "setStatus", playerId: r.matches[0].teamA[0], status: "away" });
    expect(proposeSubs(s, nextDraft(s)!).unfilled).toHaveLength(1);
    s = run(s, { type: "addPlayers", names: ["Walk In"] });
    s = run(s, { type: "setStatus", playerId: s.players.at(-1)!.id, status: "checked_in" });
    const t = start(s);
    expect(onCourt(active(t)[0])).toContain(s.players.at(-1)!.id);
    check(t);
  });
  it("redraws with who's here when nobody can step in", () => {
    let s = run(setup(26, 21), { type: "updateSettings", settings: { ...setup().settings, teamSize: 4, nets: 3 } }, { type: "startSession1" });
    const r = nextDraft(s)!;
    expect(() => run(s, { type: "startRound", roundId: r.id, rev: r.rev, subs: [] })).toThrow("aren't enough people");
    s = run(s, { type: "redraw", checkedInOnly: true });
    expect(nextDraft(s)!.matches).toHaveLength(2);
    expect(active(start(s))).toHaveLength(1);
  });
  it("won't start a draw that changed", () => {
    const s = run(setup(), { type: "startSession1" });
    const r = nextDraft(s)!;
    const t = run(s, { type: "redraw", checkedInOnly: false });
    expect(() => run(t, { type: "startRound", roundId: r.id, rev: r.rev, subs: [] })).toThrow("draw changed");
  });
  it("redraws around someone who leaves", () => {
    const s = run(setup(), { type: "startSession1" });
    const gone = nextDraft(s)!.matches[0].teamA[0];
    const t = run(s, { type: "setStatus", playerId: gone, status: "withdrawn" });
    expect(t.rounds.some((r) => onCourt(r).includes(gone))).toBe(false);
    expect(t.rounds).toHaveLength(5);
  });
});

describe("admin controls", () => {
  it("swaps a playing and a sitting player", () => {
    const s = run(setup(), { type: "startSession1" });
    const r = nextDraft(s)!;
    const [a, b] = [r.matches[0].teamA[0], r.byes[0].playerId];
    const t = nextDraft(run(s, { type: "swapPlayers", roundId: r.id, rev: r.rev, a, b }))!;
    expect(t.matches[0].teamA[0]).toBe(b);
    expect(t.byes[0]).toEqual({ playerId: a, reason: "rotation" });
    expect(t.rev).not.toBe(r.rev);
  });
  it("undoes a start, but not once a score is in", () => {
    const s = start(run(setup(), { type: "startSession1" }));
    const id = active(s)[0].id;
    expect(nextDraft(run(s, { type: "undoStart", roundId: id }))!.id).toBe(id);
    const t = run(s, { type: "score", roundId: id, court: 1, a: 21, b: 3, timeExpired: false });
    expect(() => run(t, { type: "undoStart", roundId: id })).toThrow();
  });
  it("closes a session early, and drops to fewer nets", () => {
    let s = start(run(setup(), { type: "startSession1" }));
    s = scoreRound(s, active(s)[0]);
    const fewer = run(s, { type: "updateSettings", settings: { ...s.settings, nets: 3 } });
    expect(nextDraft(fewer)!.matches).toHaveLength(3);
    s = run(s, { type: "updateSettings", settings: { ...s.settings, rounds: { ...s.settings.rounds, session1: 1 } } });
    expect(s.stage).toBe("session2");
    expect(nextDraft(s)!.stage).toBe("session2");
    expect(() => run(s, { type: "updateSettings", settings: { ...s.settings, teamSize: 4 } })).toThrow();
  });
  it("corrects and voids finished matches without touching later rounds", () => {
    let s = run(setup(), { type: "startSession1" });
    s = scoreRound(start(s), active(start(s))[0]);
    const before = currentRatings(s);
    const t = run(s, { type: "score", roundId: "session1-1", court: 1, a: 9, b: 21, timeExpired: false });
    expect(t.rounds.slice(1)).toEqual(s.rounds.slice(1));
    const v = run(s, { type: "voidMatch", roundId: "session1-1", court: 1 });
    expect(currentRatings(v)).not.toEqual(before);
    expect(run(v, { type: "score", roundId: "session1-1", court: 1, a: 21, b: 12, timeExpired: false }).rounds[0].matches[0].voided).toBeUndefined();
  });
  it("rejects impossible scores and duplicate names", () => {
    const s = start(run(setup(), { type: "startSession1" }));
    expect(() => run(s, { type: "score", roundId: "session1-1", court: 1, a: 21, b: 20, timeExpired: false })).toThrow("time ran out");
    expect(() => run(s, { type: "addPlayers", names: ["player 1"] })).toThrow("already on the roster");
  });
});

describe("ladder", () => {
  const review = () => playSessions(run(setup(), { type: "startSession1" }));

  it("notices when a correction would change the pools", () => {
    let s = run(review(), { type: "startLadder" });
    expect(poolsOutOfDate(s)).toBe(false);
    for (const r of sessionRounds(s)) for (const m of r.matches) {
      const { a, b } = m.score!;
      s = run(s, { type: "score", roundId: r.id, court: m.court, a: b, b: a, timeExpired: false });
    }
    expect(poolsOutOfDate(s)).toBe(true);
  });
  it("swaps players between pools and rebuilds when someone leaves", () => {
    const s = review();
    const [a, b] = [s.pools[0].players[5], s.pools[1].players[0]];
    const t = run(s, { type: "swapPools", a, b });
    expect(t.pools[0].players).toContain(b);
    const u = run(t, { type: "setStatus", playerId: b, status: "away" });
    expect(u.pools.flatMap((p) => p.players)).not.toContain(b);
    expect(u.pools.map((p) => p.players.length)).toEqual([6, 9, 10, 10]);
  });
  it("runs courts independently", () => {
    let s = run(review(), { type: "startLadder" });
    s = scoreRound(s, active(s).find((r) => r.pool === 2)!);
    expect(active(s).map((r) => [r.pool, r.number]).sort()).toEqual([[1, 1], [2, 2], [3, 1], [4, 1]]);
    s = run(s, { type: "setPaused", paused: true });
    s = scoreRound(s, active(s).find((r) => r.pool === 3)!);
    expect(active(s).some((r) => r.pool === 3)).toBe(false);
    s = run(s, { type: "setPaused", paused: false });
    expect(active(s).some((r) => r.pool === 3)).toBe(true);
  });
  it("fills a top-pool gap from below, as a loss for whoever is missing", () => {
    let s = run(review(), { type: "startLadder" });
    const r = active(s).find((x) => x.pool === 1)!;
    const missing = r.matches[0].teamA[0];
    const [substitute] = subCandidates(s, r);
    expect(s.pools[0].players).not.toContain(substitute);
    s = run(s, { type: "substitute", roundId: r.id, missing, substitute });
    expect(s.players.find((p) => p.id === missing)!.status).toBe("away");
    s = scoreRound(s, active(s).find((x) => x.pool === 1)!);
    // Their next match waits until they return or are replaced.
    expect(active(s).some((x) => x.pool === 1)).toBe(false);
    s = run(s, { type: "setStatus", playerId: missing, status: "checked_in" });
    expect(active(s).some((x) => x.pool === 1)).toBe(true);
    s = playLadder(s);
    const row = poolStandings(s, s.pools[0]);
    expect(row.find((x) => x.playerId === missing)!.record.forfeits).toBe(1);
    expect(row.map((x) => x.playerId)).not.toContain(substitute);
    check(s);
  });
  it("prefers a pool member who is sitting out", () => {
    const s = run(review(), { type: "startLadder" });
    const r = active(s).find((x) => x.pool === 2)!;
    expect(r.byes.map((b) => b.playerId)).toContain(subCandidates(s, r)[0]);
  });
  it("redraws a lower pool when someone joins or leaves", () => {
    let s = run(review(), { type: "startLadder" }, { type: "addPlayers", names: ["Late"] });
    const late = s.players.at(-1)!.id;
    s = run(s, { type: "setStatus", playerId: late, status: "checked_in" });
    expect(() => run(s, { type: "addToPool", playerId: late, pool: 1 })).toThrow("top pool");
    s = run(s, { type: "addToPool", playerId: late, pool: 4 });
    expect(s.rounds.filter((r) => r.pool === 4)).toHaveLength(3);
    const leaver = s.pools[3].players[0];
    s = playLadder(run(s, { type: "setStatus", playerId: leaver, status: "withdrawn" }));
    expect(s.rounds.filter((r) => r.pool === 4 && r.number > 1).some((r) => onCourt(r).includes(leaver))).toBe(false);
    expect(poolStandings(s, s.pools[3]).at(-1)!.playerId).toBe(leaver);
    expect(run(s, { type: "finish" }).stage).toBe("complete");
    check(s);
  });
});

describe("expected times", () => {
  const MIN = 60_000;
  const at = (s: TournamentState, minutes: number, ...cs: Command[]) => cs.reduce((x, c) => applyCommand(x, c, minutes * MIN), s);
  const begin = (s: TournamentState, minutes: number) => {
    const r = nextDraft(s)!;
    return at(s, minutes, { type: "startRound", roundId: r.id, rev: r.rev, subs: [] });
  };
  const drawn = (startTime?: string) => {
    const s = setup();
    return run(s, { type: "updateSettings", settings: { ...s.settings, startTime } }, { type: "startSession1" });
  };

  it("counts from the start time before play, with breaks between stages", () => {
    const s = drawn("09:00");
    const clock = (stage: "session1" | "session2" | "ladder", number: number) => expectedTime(s, { stage, number }, 0);
    expect(clock("session1", 1)).toEqual({ clock: "9:00 AM" });
    expect(clock("session1", 5)).toEqual({ clock: "10:40 AM" });
    expect(clock("session2", 1)).toEqual({ clock: "11:15 AM" });
    expect(clock("ladder", 1)).toEqual({ clock: "1:05 PM" });
    expect(expectedTime(drawn(), { stage: "session1", number: 1 }, 0)).toBeUndefined();
  });
  it("writes midnight and noon correctly", () => {
    expect([clockAfter("00:05", 0), clockAfter("11:30", 30), clockAfter("23:30", 45)]).toEqual(["12:05 AM", "12:00 PM", "12:15 AM"]);
  });
  it("follows the real pace once play begins, even without a start time", () => {
    const s = begin(drawn(), 100);
    expect(expectedTime(s, { stage: "session1", number: 2 }, 101 * MIN)).toEqual({ at: 125 * MIN });
    expect(expectedTime(s, { stage: "session2", number: 1 }, 101 * MIN)).toEqual({ at: 235 * MIN });
    // Ten minutes over: later rounds all move back, leaving time to change courts.
    expect(expectedTime(s, { stage: "session1", number: 2 }, 130 * MIN)).toEqual({ at: 135 * MIN });
    expect(expectedTime(s, { stage: "session2", number: 1 }, 130 * MIN)).toEqual({ at: 245 * MIN });
  });
  it("times each ladder court separately", () => {
    let s = run(playSessions(drawn("09:00")), { type: "startLadder" });
    const r = active(s).find((x) => x.pool === 2)!;
    for (const m of r.matches) s = at(s, 10, { type: "score", roundId: r.id, court: m.court, a: 21, b: 10, timeExpired: false });
    expect(expectedTime(s, { stage: "ladder", number: 3, pool: 2 }, 11 * MIN)).toEqual({ at: 35 * MIN });
    expect(expectedTime(s, { stage: "ladder", number: 2, pool: 1 }, 11 * MIN)).toEqual({ at: 1000 + 25 * MIN });
  });
  it("keeps every draw when only the start time changes, and locks it once play starts", () => {
    const s = drawn("09:00");
    const change: Command = { type: "updateSettings", settings: { ...s.settings, startTime: "10:30" } };
    expect(run(s, change).rounds).toEqual(s.rounds);
    expect(() => run(begin(s, 1), change)).toThrow("start time can't change");
    expect(settingsSchema.safeParse({ ...s.settings, startTime: "25:00" }).success).toBe(false);
    expect(settingsSchema.safeParse(newTournament(1).settings).success).toBe(true);
  });
});
