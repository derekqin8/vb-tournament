import { describe, expect, it } from "vitest";
import { applyCommand, nextDraft, onCourt, type Command } from "../src/tournament/commands";
import { applyPlayerCommand, playerView, type PlayerCommand } from "../src/tournament/player";
import { newTournament, type LiveRound, type TournamentState } from "../src/tournament/state";

const run = (s: TournamentState, ...cs: Command[]) => cs.reduce((x, c) => applyCommand(x, c, 1000), s);
const act = (s: TournamentState, id: string, c: PlayerCommand) => applyPlayerCommand(s, id, c, 1000)?.state ?? s;
const active = (s: TournamentState) => s.rounds.filter((r) => r.status === "active");
const view = (s: TournamentState, id: string) => playerView(s, id, 1000);

function setup(here = 36): TournamentState {
  const base = newTournament(7);
  let s = run(base, { type: "updateSettings", settings: { ...base.settings, startTime: "09:00" } },
    { type: "addPlayers", names: Array.from({ length: 36 }, (_, i) => `Player ${i + 1}`) }, { type: "openCheckIn" });
  for (const p of s.players.slice(0, here)) s = act(s, p.id, { type: "checkIn" });
  return s;
}
const start = (s: TournamentState) => { const r = nextDraft(s)!; return run(s, { type: "startRound", roundId: r.id, rev: r.rev, subs: [] }); };
const playing = () => start(run(setup(), { type: "startSession1" }));
const enter = (s: TournamentState, r: LiveRound, i: number, mine: number, theirs: number, extra = {}) =>
  act(s, r.matches[i].teamA[0], { type: "score", roundId: r.id, court: r.matches[i].court, mine, theirs, timeExpired: false, ...extra });
const finishRound = (s: TournamentState) => { const r = active(s)[0]; return r.matches.reduce((x, _, i) => enter(x, r, i, 21, 10), s); };
function toPools(s: TournamentState) {
  while (s.stage !== "pool_review") s = finishRound(active(s).length ? s : start(s));
  return s;
}
const finish = (s: TournamentState) => {
  s = run(s, { type: "startLadder" });
  while (active(s).length) s = finishRound(s);
  return run(s, { type: "finish" });
};

describe("checking in", () => {
  it("works once open, and is safe to repeat", () => {
    const closed = run(newTournament(1), { type: "addPlayers", names: ["Sam"] });
    const sam = closed.players[0].id;
    expect(view(closed, sam).canCheckIn).toBe(false);
    expect(() => act(closed, sam, { type: "checkIn" })).toThrow("isn't open");
    const s = act(run(closed, { type: "openCheckIn" }), sam, { type: "checkIn" });
    expect(s.players[0].status).toBe("checked_in");
    expect(applyPlayerCommand(s, sam, { type: "checkIn" }, 0)).toBeUndefined();
    const gone = run(s, { type: "setStatus", playerId: sam, status: "withdrawn" });
    expect(() => act(gone, sam, { type: "checkIn" })).toThrow("organizer");
  });
});

describe("entering scores", () => {
  it("records the score the right way round for either team", () => {
    const s = playing();
    const r = active(s)[0];
    const m = r.matches[0];
    const c = { type: "score", roundId: r.id, court: m.court, mine: 21, theirs: 15, timeExpired: false } as const;
    expect(act(s, m.teamA[1], c).rounds[0].matches[0].score).toEqual({ a: 21, b: 15 });
    expect(act(s, m.teamB[1], c).rounds[0].matches[0].score).toEqual({ a: 15, b: 21 });
  });
  it("refuses other people's matches, rounds that haven't started and impossible scores", () => {
    const s = playing();
    const [r, later] = s.rounds;
    const c = { type: "score", roundId: r.id, court: r.matches[0].court, mine: 21, theirs: 15, timeExpired: false } as const;
    expect(() => act(s, r.matches[1].teamA[0], c)).toThrow("not in that match");
    expect(() => act(s, r.byes[0].playerId, c)).toThrow("not in that match");
    expect(() => act(s, later.matches[0].teamA[0], { ...c, roundId: later.id })).toThrow("hasn't started");
    expect(() => enter(s, r, 0, 21, 21)).toThrow("tie");
    expect(() => enter(s, r, 0, 15, 12)).toThrow("time ran out");
    const voided = run(s, { type: "voidMatch", roundId: r.id, court: r.matches[0].court });
    expect(() => act(voided, r.matches[0].teamA[0], c)).toThrow("cancelled");
  });
  it("keeps the first of two different scores and tells the admin", () => {
    let s = playing();
    const r = active(s)[0];
    const m = r.matches[0];
    s = enter(s, r, 0, 21, 15);
    const same = { type: "score", roundId: r.id, court: m.court, mine: 15, theirs: 21, timeExpired: false } as const;
    expect(applyPlayerCommand(s, m.teamB[0], same, 0)).toBeUndefined();
    s = act(s, m.teamB[0], { ...same, theirs: 22, mine: 20 });
    expect(s.rounds[0].matches[0].score).toEqual({ a: 21, b: 15 });
    expect(s.disputes).toEqual([{ roundId: r.id, court: m.court, playerId: m.teamB[0], a: 22, b: 20 }]);
    expect(view(s, m.teamB[0]).rows[0].match?.disputed).toEqual({ mine: 20, theirs: 22 });
    expect(view(s, m.teamA[0]).rows[0].match?.disputed).toBeUndefined();
    expect(run(s, { type: "dismissDispute", roundId: r.id, court: m.court }).disputes).toEqual([]);
    expect(run(s, { type: "score", roundId: r.id, court: m.court, a: 22, b: 20, timeExpired: false }).disputes).toEqual([]);
  });
  it("lets players fix a score they have seen, until the next round starts", () => {
    let s = finishRound(playing());
    const r = s.rounds[0];
    expect(view(s, r.matches[0].teamA[0]).rows[0].match?.editable).toBe(true);
    s = enter(s, r, 0, 21, 19, { replaces: { mine: 21, theirs: 10 } });
    expect(s.rounds[0].matches[0].score).toEqual({ a: 21, b: 19 });
    s = start(s);
    expect(view(s, r.matches[0].teamA[0]).rows[0].match?.editable).toBe(false);
    expect(() => enter(s, r, 0, 21, 12, { replaces: { mine: 21, theirs: 19 } })).toThrow("only the organizer");
  });
  it("closes session scores once the ladder starts", () => {
    const pools = toPools(playing());
    const last = pools.rounds.at(-1)!;
    expect(view(pools, last.matches[0].teamA[0]).rows.find((x) => x.key === last.id)?.match?.editable).toBe(true);
    const s = run(pools, { type: "startLadder" });
    expect(() => enter(s, last, 0, 21, 12, { replaces: { mine: 21, theirs: 10 } })).toThrow("only the organizer");
  });
});

describe("what a player sees", () => {
  it("says where to be and when", () => {
    let s = run(setup(), { type: "startSession1" });
    const [first, second] = s.rounds;
    const on = first.matches[1].teamB[0];
    expect(view(s, on).now).toMatchObject({ title: `Court ${first.matches[1].court}`, time: { clock: "9:00 AM" } });
    const off = first.byes.map((b) => b.playerId).find((p) => onCourt(second).includes(p))!;
    expect(view(s, off).now).toMatchObject({ time: { clock: "9:25 AM" }, note: "You're sitting out until then." });
    s = start(s);
    expect(view(s, on).now?.live).toEqual({ startedAt: 1000, minutes: 20 });
    expect(view(s, on).now?.match?.mine.map((p) => p.name)).toContain("You");
    // Every round of the day has a line: five drawn, then session 2 and the ladder.
    expect(view(s, on).rows).toHaveLength(7);
  });
  it("has something to say to everyone at every point of the day", () => {
    let s = run(setup(34), { type: "startSession1" });
    const check = () => s.players.forEach((p) => {
      const v = view(s, p.id);
      expect(s.stage === "complete" ? "done" : v.now?.title).toBeTruthy();
      // Nobody is told to be on a court they aren't on.
      const court = v.now?.match?.court;
      if (court) expect(s.rounds.some((r) => r.status !== "done" && r.matches.some((m) => m.court === court && [...m.teamA, ...m.teamB].includes(p.id)))).toBe(true);
    });
    const subs = () => { const r = nextDraft(s)!; return run(s, { type: "startRound", roundId: r.id, rev: r.rev, subs: [] }); };
    while (s.stage === "session1" || s.stage === "session2") {
      check();
      s = subs();
      const r = active(s)[0];
      r.matches.forEach((_, i) => { check(); s = enter(s, r, i, 21, 10); });
    }
    check();
    s = run(s, { type: "startLadder" });
    while (active(s).length) { check(); s = finishRound(s); }
    check();
  });
  it("never includes ratings or other players' records before the end", () => {
    let s = finishRound(playing());
    s = toPools(s);
    for (const state of [s, run(s, { type: "startLadder" })]) {
      const text = JSON.stringify(view(state, "p1"));
      expect(text).not.toMatch(/"(elo|ratings?|token|pools|seed|players|playerId)"/i);
      for (const p of state.players) expect(text).not.toContain(`"${p.id}"`);
    }
    expect(view(s, "p1").record?.rank?.of).toBe(36);
  });
  it("shows the pool place in the ladder, and nothing pending at the end", () => {
    const s = finish(toPools(playing()));
    const top = s.pools[0].players[0];
    expect(view(s, top).ladder).toMatchObject({ pool: 1, of: 6 });
    expect(view(s, top).record?.rank).toBeUndefined();
    expect(view(s, top).now).toBeUndefined();
    expect(view(s, top).rows.some((r) => r.match?.editable)).toBe(false);
  });
});
