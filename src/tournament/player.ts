import { z } from "zod";
import { computeRecords, rankForPools, scoreError, type Match, type PlayerId, type PlayerStatus, type Score } from "../engine";
import { applyCommand, CommandError, currentRatings, onCourt, playerIds, poolStandings, started } from "./commands";
import { roundName } from "./describe";
import type { EventStage, LiveRound, TournamentState } from "./state";
import { afterRound, expectedTime, type ExpectedTime } from "./times";

// ---------- What a player's link lets them do ----------

const points = z.number().int().min(0).max(99);
export const playerCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("checkIn") }),
  z.object({
    type: z.literal("score"), roundId: z.string().max(64), court: z.number().int(),
    mine: points, theirs: points, timeExpired: z.boolean(),
    /** The saved score being corrected, so nobody overwrites one they haven't seen. */
    replaces: z.object({ mine: points, theirs: points }).optional(),
  }),
]);
export type PlayerCommand = z.infer<typeof playerCommandSchema>;

const has = (m: Match, id: PlayerId) => m.teamA.includes(id) || m.teamB.includes(id);
const flip = (m: Match, id: PlayerId, x: { a: number; b: number }) =>
  m.teamA.includes(id) ? { mine: x.a, theirs: x.b } : { mine: x.b, theirs: x.a };

/** Players can fix a score until the next round starts, or the next match on that ladder court. */
function canCorrect(s: TournamentState, r: LiveRound): boolean {
  if (r.status === "active") return true;
  if (r.status === "draft" || s.stage === "complete") return false;
  if (r.stage !== "ladder" && s.stage === "ladder") return false;
  const later = (x: LiveRound) => (x.stage === r.stage ? x.pool === r.pool && x.number > r.number : r.stage === "session1" && x.stage === "session2");
  return !started(s).some(later);
}

/** Returns the new state and a line for the change history, or nothing if there's nothing to change. */
export function applyPlayerCommand(s: TournamentState, id: PlayerId, c: PlayerCommand, now: number): { state: TournamentState; summary: string } | undefined {
  const fail = (message: string): never => { throw new CommandError(message); };
  const me = s.players.find((p) => p.id === id) ?? fail("This link no longer works. Ask the organizer for a new one.");
  if (c.type === "checkIn") {
    if (me.status === "checked_in") return undefined;
    if (s.stage === "setup") fail("Check-in isn't open yet.");
    if (me.status === "withdrawn") fail("You're marked as gone for the day. Ask the organizer to check you in.");
    return { state: applyCommand(s, { type: "setStatus", playerId: id, status: "checked_in" }, now), summary: `${me.name} checked in` };
  }
  const r = s.rounds.find((x) => x.id === c.roundId);
  const m = r?.matches.find((x) => x.court === c.court);
  if (!r || !m || !has(m, id)) return fail("You're not in that match any more. Check your page for your current one.");
  if (r.status === "draft") fail("That match hasn't started yet.");
  if (m.voided) fail("The organizer cancelled this match, so it doesn't need a score.");
  const score = m.teamA.includes(id) ? { a: c.mine, b: c.theirs } : { a: c.theirs, b: c.mine };
  const where = `${roundName(r)}, court ${m.court}`;
  if (m.score) {
    if (m.score.a === score.a && m.score.b === score.b) return undefined;
    const problem = scoreError({ ...score, timeExpired: c.timeExpired }, s.settings);
    if (problem) fail(problem);
    const saved = flip(m, id, m.score);
    if (!c.replaces || c.replaces.mine !== saved.mine || c.replaces.theirs !== saved.theirs) {
      // The first score stands. The organizer decides.
      const state = structuredClone(s);
      const others = (state.disputes ?? []).filter((d) => !(d.roundId === r.id && d.court === m.court));
      state.disputes = [...others, { roundId: r.id, court: m.court, playerId: id, ...score, ...(c.timeExpired ? { timeExpired: true } : {}) }];
      return { state, summary: `${where}: ${me.name} entered ${score.a}-${score.b}, but ${m.score.a}-${m.score.b} was already saved` };
    }
    if (!canCorrect(s, r)) fail("Play has moved on, so only the organizer can change this score.");
  }
  const state = applyCommand(s, { type: "score", roundId: r.id, court: m.court, ...score, timeExpired: c.timeExpired }, now);
  return { state, summary: `${where}: ${score.a}-${score.b}${m.score ? ` (was ${m.score.a}-${m.score.b})` : ""}` };
}

// ---------- What a player may see ----------
// Everything on a player's page comes from here. Other players' records, standings and Elo stay out until the end.

type Person = { name: string; missing?: boolean };
export interface MatchView {
  roundId: string;
  court: number;
  mine: Person[];
  theirs: Person[];
  score?: Score;
  voided?: boolean;
  /** Players can still change the saved score. */
  editable: boolean;
  /** This player entered something other than the saved score. */
  disputed?: { mine: number; theirs: number };
}
export interface Row {
  key: string;
  label: string;
  state: "done" | "live" | "next" | "later";
  time?: ExpectedTime;
  match?: MatchView;
  /** Shown when there's no match for them in this round. */
  note?: string;
}
export interface PlayerView {
  name: string;
  status: PlayerStatus;
  stage: EventStage;
  canCheckIn: boolean;
  /** `when` says what the time is for. Without it, it's when to be on court. */
  now?: { title: string; time?: ExpectedTime; when?: string; note?: string; match?: MatchView; live?: { startedAt: number; minutes: number } };
  rows: Row[];
  record?: { wins: number; losses: number; pointDiff: number; rank?: { place: number; of: number } };
  ladder?: { pool: number; wins: number; losses: number; place: number; of: number };
}

export function playerView(s: TournamentState, id: PlayerId, now: number): PlayerView {
  const me = s.players.find((p) => p.id === id)!;
  const people = new Map(s.players.map((p) => [p.id, p]));
  const pool = s.pools.find((p) => p.players.includes(id));
  const ladder = s.stage === "ladder" || s.stage === "complete";
  const when = (r: Parameters<typeof afterRound>[1]) => expectedTime(s, r, now);

  const matchView = (r: LiveRound): MatchView | undefined => {
    const m = r.matches.find((x) => has(x, id));
    if (!m) return undefined;
    const person = (p: PlayerId): Person => ({
      name: p === id ? "You" : (people.get(p)?.name ?? "Unknown"),
      ...(r.status === "draft" && p !== id && people.get(p)?.status !== "checked_in" ? { missing: true } : {}),
    });
    const [mine, theirs] = m.teamA.includes(id) ? [m.teamA, m.teamB] : [m.teamB, m.teamA];
    const dispute = s.disputes?.find((d) => d.roundId === r.id && d.court === m.court && d.playerId === id);
    const score = m.score && flip(m, id, m.score);
    return {
      roundId: r.id, court: m.court, mine: mine.map(person), theirs: theirs.map(person),
      ...(score ? { score: { a: score.mine, b: score.theirs, ...(m.score!.timeExpired ? { timeExpired: true } : {}) } } : {}),
      ...(m.voided ? { voided: true } : {}),
      editable: !!m.score && !m.voided && canCorrect(s, r),
      ...(dispute ? { disputed: flip(m, id, dispute) } : {}),
    };
  };

  const order = { session1: 0, session2: 1, ladder: 2 };
  const rounds = s.rounds
    .filter((r) => r.stage !== "ladder" || (ladder && (r.pool === pool?.rank || onCourt(r).includes(id))))
    .sort((x, y) => order[x.stage] - order[y.stage] || x.number - y.number);
  const open = (r: LiveRound) => {
    const m = r.matches.find((x) => has(x, id));
    return r.status === "active" && m && !m.score && !m.voided;
  };

  const rows: Row[] = rounds.map((r) => {
    const match = matchView(r);
    const missed = r.byes.some((b) => b.playerId === id && b.reason === "forfeited");
    return {
      key: r.id, label: r.stage === "ladder" ? `Ladder, match ${r.number}` : roundName(r),
      state: open(r) ? "live" : r.status === "draft" ? "next" : "done",
      ...(r.status === "draft" ? { time: when(r) } : { time: { at: r.startedAt! } }),
      ...(match ? { match } : { note: missed ? "Missed" : r.status === "done" ? "Sat out" : "Sitting out" }),
    };
  });
  // Rounds with a time but no teams yet.
  const { rounds: planned } = s.settings;
  if (s.stage === "session2") {
    const drawn = s.rounds.filter((r) => r.stage === "session2").length;
    for (let n = drawn + 1; n <= planned.session2; n++) {
      const slot = { stage: "session2" as const, number: n };
      rows.push({ key: `later-${n}`, label: roundName(slot), state: "later", time: when(slot), note: "Teams set after the round before" });
    }
  }
  const later = (stage: "session1" | "session2" | "ladder", label: string) =>
    rows.push({ key: stage, label, state: "later", time: when({ stage, number: 1 }), note: `${planned[stage]} ${stage === "ladder" ? "matches" : "rounds"}` });
  const early = s.stage === "setup" || s.stage === "checkin";
  if (early) later("session1", "Session 1");
  if (early || s.stage === "session1") later("session2", "Session 2");
  if (!ladder) later("ladder", "Ladder");

  const results = started(s);
  const records = computeRecords(playerIds(s), results);
  const mine = records.get(id)!;
  const played = (p: PlayerId) => records.get(p)!.wins + records.get(p)!.losses > 0;
  const ratings = currentRatings(s);
  const ranked = rankForPools(playerIds(s).filter(played), results, ratings, s.seed);
  const place = ladder && pool ? poolStandings(s, pool).find((x) => x.playerId === id) : undefined;

  return {
    name: me.name, status: me.status, stage: s.stage,
    canCheckIn: s.stage !== "setup" && s.stage !== "complete" && (me.status === "expected" || me.status === "away"),
    now: headline(),
    rows,
    ...(played(id) ? {
      record: {
        wins: mine.wins, losses: mine.losses, pointDiff: mine.pointDiff,
        // In the ladder, the place in their pool is what counts.
        ...(ladder ? {} : { rank: { place: ranked.indexOf(id) + 1, of: ranked.length } }),
      },
    } : {}),
    ...(place ? { ladder: { pool: pool!.rank, wins: place.record.wins, losses: place.record.losses, place: place.place, of: pool!.players.length } } : {}),
  };

  function headline(): PlayerView["now"] {
    if (s.stage === "complete") return undefined;
    if (me.status === "withdrawn") return { title: "You've left for the day", note: "If that's wrong, ask the organizer to check you in." };
    if (s.stage === "setup" || s.stage === "checkin") {
      const time = when({ stage: "session1", number: 1 });
      if (s.stage === "setup") return { title: "Check-in isn't open yet", time, when: "First matches at", note: "When you get to the venue, open this page and tap the check-in button." };
      return { title: me.status === "checked_in" ? "You're checked in" : "Check-in is open", time, when: "First matches at", note: "Your court and team appear here once session 1 is drawn." };
    }
    if (s.stage === "pool_review") {
      return { title: "The ladder is next", time: when({ stage: "ladder", number: 1 }), when: "Starts at", note: "The organizer is putting everyone in pools by skill. Your court and team appear here when the ladder starts." };
    }
    const live = rounds.find(open);
    if (live) {
      const match = matchView(live)!;
      return { title: `Court ${match.court}`, match, live: { startedAt: live.startedAt!, minutes: s.settings.timeCapMinutes } };
    }
    const pending = rounds.filter((r) => r.status !== "done" && !(r.status === "active" && onCourt(r).includes(id)));
    const next = pending.find((r) => r.status === "draft" && onCourt(r).includes(id));
    if (next) {
      const match = matchView(next)!;
      const sitting = pending.indexOf(next) > 0;
      return { title: `Court ${match.court}`, time: when(next), match, ...(sitting ? { note: "You're sitting out until then." } : {}) };
    }
    if (s.stage === "ladder") {
      if (!pool) return { title: "You're not in a pool", note: "Ask the organizer if you can still join one." };
      return { title: "You've played all your matches", note: "Final results appear here when every pool is done." };
    }
    const last = rounds.filter((r) => r.stage === s.stage).at(-1);
    const upcoming = last ? afterRound(s, last) : { stage: s.stage as "session1" | "session2", number: 1 };
    return {
      title: pending.length ? "Sitting out this round" : "Your next match",
      time: when(upcoming), when: upcoming.stage === "ladder" ? "Ladder starts at" : "Next round at",
      note: upcoming.stage === "ladder" ? "The ladder is next. Your court and team are set once session 2 finishes."
        : pending.length ? "Courts and teams for the next round are set when this one finishes."
        : "Your court and team are set when this round finishes.",
    };
  }
}
