import { z } from "zod";
import {
  byeCounts, checkIn, courtsUsed, draftLadder, draftRound, draftSession, formPools, minLadderMatches,
  missingPlayers, rankForPools, rankPool, replayRatings, scoreError, substituteMissing, topPoolEligible,
  type PlayerId, type Pool, type PoolStanding, type Ratings, type Round, type SubstitutionResult,
} from "../engine";
import { roundId, type LiveRound, type RosterPlayer, type TournamentState } from "./state";

/** A problem to show the admin as is. */
export class CommandError extends Error {}

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const id = z.string().min(1).max(64);

export const settingsSchema = z
  .object({
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid start time.").optional(),
    nets: int(1, 12),
    teamSize: int(2, 6),
    target: int(5, 50),
    cap: int(5, 60),
    timeCapMinutes: int(5, 90),
    changeoverMinutes: int(0, 30),
    breakMinutes: int(0, 240),
    rounds: z.object({ session1: int(1, 20), session2: int(1, 20), ladder: int(1, 20) }),
  })
  .refine((s) => s.cap >= s.target, "The point cap can't be below the target score.")
  .refine((s) => s.rounds.ladder >= minLadderMatches(s.teamSize), {
    error: "The ladder is too short for this team size.",
  });

export const commandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("updateSettings"), settings: settingsSchema }),
  z.object({ type: z.literal("addPlayers"), names: z.array(z.string().trim().min(1).max(40)).min(1).max(100) }),
  z.object({ type: z.literal("renamePlayer"), playerId: id, name: z.string().trim().min(1).max(40) }),
  z.object({ type: z.literal("removePlayer"), playerId: id }),
  z.object({ type: z.literal("createLinks") }),
  z.object({ type: z.literal("replaceLink"), playerId: id }),
  z.object({ type: z.literal("dismissDispute"), roundId: id, court: int(1, 12) }),
  z.object({ type: z.literal("setStatus"), playerId: id, status: z.enum(["expected", "checked_in", "away", "withdrawn"]) }),
  z.object({ type: z.literal("openCheckIn") }),
  z.object({ type: z.literal("startSession1") }),
  z.object({ type: z.literal("redraw"), checkedInOnly: z.boolean() }),
  z.object({ type: z.literal("swapPlayers"), roundId: id, rev: z.number(), a: id, b: id }),
  z.object({
    type: z.literal("startRound"), roundId: id, rev: z.number(),
    /** The substitutions the admin was shown and agreed to. */
    subs: z.array(z.object({ missing: id, substitute: id })),
  }),
  z.object({ type: z.literal("undoStart"), roundId: id }),
  z.object({ type: z.literal("substitute"), roundId: id, missing: id, substitute: id }),
  z.object({
    type: z.literal("score"), roundId: id, court: int(1, 12),
    a: int(0, 99), b: int(0, 99), timeExpired: z.boolean(),
  }),
  z.object({ type: z.literal("voidMatch"), roundId: id, court: int(1, 12) }),
  z.object({ type: z.literal("rebuildPools") }),
  z.object({ type: z.literal("swapPools"), a: id, b: id }),
  z.object({ type: z.literal("startLadder") }),
  z.object({ type: z.literal("addToPool"), playerId: id, pool: int(1, 12) }),
  z.object({ type: z.literal("endPool"), pool: int(1, 12) }),
  z.object({ type: z.literal("setPaused"), paused: z.boolean() }),
  z.object({ type: z.literal("finish") }),
]);

export type Command = z.infer<typeof commandSchema>;

const fail = (message: string): never => {
  throw new CommandError(message);
};
const need: (ok: unknown, message: string) => asserts ok = (ok, message) => {
  if (!ok) fail(message);
};

// ---------- Reading the state ----------

export const isSession = (s: TournamentState): boolean => s.stage === "session1" || s.stage === "session2";
export const onCourt = (r: Round): PlayerId[] => r.matches.flatMap((m) => [...m.teamA, ...m.teamB]);
export const started = (s: TournamentState): LiveRound[] => s.rounds.filter((r) => r.status !== "draft");
export const sessionRounds = (s: TournamentState): LiveRound[] => started(s).filter((r) => r.stage !== "ladder");
export const playerIds = (s: TournamentState): PlayerId[] => s.players.map((p) => p.id);
export const currentRatings = (s: TournamentState): Ratings => replayRatings(playerIds(s), started(s));

/** The next round waiting to start. In the ladder, give the pool. */
export const nextDraft = (s: TournamentState, pool?: number): LiveRound | undefined =>
  s.rounds.find((r) => r.status === "draft" && r.stage === s.stage && r.pool === pool);

const checkedIn = (s: TournamentState) => s.players.filter((p) => p.status === "checked_in");
const player = (s: TournamentState, playerId: PlayerId): RosterPlayer =>
  s.players.find((p) => p.id === playerId) ?? fail("That player isn't in this tournament.");
const round = (s: TournamentState, rid: string): LiveRound =>
  s.rounds.find((r) => r.id === rid) ?? fail("That round no longer exists. It may have been redrawn.");

const busy = (s: TournamentState, except?: LiveRound): Set<PlayerId> =>
  new Set(
    s.rounds
      .filter((r) => r.status === "active" && r !== except)
      .flatMap((r) => r.matches.filter((m) => !m.score && !m.voided).flatMap((m) => [...m.teamA, ...m.teamB])),
  );

/** Who is missing from a drafted session round, and who would step in. */
export function proposeSubs(s: TournamentState, r: LiveRound): SubstitutionResult & { missing: PlayerId[] } {
  const missing = missingPlayers(r, s.players);
  // Players who arrived after the draw aren't listed as sitting out, but they can step in.
  const listed = new Set([...onCourt(r), ...r.byes.map((b) => b.playerId)]);
  const arrivals = checkedIn(s).filter((p) => !listed.has(p.id));
  const withArrivals = {
    ...r,
    byes: [...r.byes, ...arrivals.map((p) => ({ playerId: p.id, reason: "not_checked_in" as const }))],
  };
  const ratings = r.stage === "session2" ? currentRatings(s) : undefined;
  return { ...substituteMissing(withArrivals, missing, s.players, started(s), ratings), missing };
}

/** Who can replace a missing player in one match, best choice first. */
export function subCandidates(s: TournamentState, r: LiveRound): PlayerId[] {
  const taken = new Set([...onCourt(r), ...busy(s, r)]);
  const counts = byeCounts(s.players, started(s));
  const members = new Set(s.pools.find((p) => p.rank === r.pool)?.players);
  const top = new Set(s.pools.find((p) => p.rank === 1)?.players);
  return checkedIn(s)
    .map((p) => p.id)
    .filter((pid) => !taken.has(pid) && (r.stage !== "ladder" || members.has(pid) || !top.has(pid)))
    .sort((x, y) => Number(members.has(y)) - Number(members.has(x)) || counts.get(y)! - counts.get(x)!);
}

/** Pool results so far. Anyone who left for the day is placed after those who stayed. */
export function poolStandings(s: TournamentState, pool: Pool): PoolStanding[] {
  const gone = new Set(s.players.filter((p) => p.status === "withdrawn").map((p) => p.id));
  const all = rankPool(pool, started(s), s.forfeits, currentRatings(s));
  const stayed = all.filter((x) => !gone.has(x.playerId));
  const shift = (list: PoolStanding[], offset: number) =>
    list.map((x) => ({ ...x, place: offset + 1 + list.findIndex((y) => y.place === x.place) }));
  return [...shift(stayed, 0), ...shift(all.filter((x) => gone.has(x.playerId)), stayed.length)];
}

function autoPools(s: TournamentState, ids: PlayerId[]): Pool[] {
  if (courtsUsed(ids.length, s.settings.nets, s.settings.teamSize) === 0) return [];
  const played = sessionRounds(s);
  const ranked = rankForPools(ids, played, replayRatings(playerIds(s), played), s.seed);
  return formPools(ranked, s.settings.nets, s.settings.teamSize, topPoolEligible(ids, played));
}

/** True when a later score correction would have put players in different pools. */
export function poolsOutOfDate(s: TournamentState): boolean {
  if (s.autoPools.length === 0) return false;
  const key = (pools: Pool[]) => JSON.stringify(pools.map((p) => [...p.players].sort()));
  return key(autoPools(s, s.autoPools.flatMap((p) => p.players))) !== key(s.autoPools);
}

// ---------- Changing the state. These work on a private copy. ----------

const nextSeed = (s: TournamentState) => (s.seed + ++s.counter * 7919) >>> 0;
const asDraft = (s: TournamentState, r: Round): LiveRound => ({
  ...r, id: roundId(r.stage, r.number, r.pool), status: "draft", rev: ++s.counter,
});

/** Redraws rounds that haven't started, keeping the next one if asked. */
function refreshDrafts(s: TournamentState, keepNext: boolean, checkedInOnly = false): void {
  if (!isSession(s)) return;
  const stage = s.stage as "session1" | "session2";
  const keep = keepNext ? nextDraft(s) : undefined;
  s.rounds = s.rounds.filter((r) => r.status !== "draft" || r === keep);
  const inStage = () => s.rounds.filter((r) => r.stage === stage).length;
  // Session 2 teams depend on the latest results, so only one round is drawn at a time.
  const ready = stage === "session1" || (!keep && !s.rounds.some((r) => r.status === "active"));
  let first = !keep;
  while (ready && inStage() < s.settings.rounds[stage]) {
    const drafted = draftRound({
      players: s.players, history: s.rounds, nets: s.settings.nets, teamSize: s.settings.teamSize,
      stage, number: inStage() + 1, seed: nextSeed(s), checkedInOnly: first && checkedInOnly,
      ...(stage === "session2" ? { ratings: currentRatings(s) } : {}),
    });
    if (!drafted) break;
    s.rounds.push(asDraft(s, drafted));
    first = false;
    if (stage === "session2") break;
  }
}

function rebuildPools(s: TournamentState): void {
  s.pools = autoPools(s, checkedIn(s).map((p) => p.id));
  s.autoPools = structuredClone(s.pools);
}

/** Moves to the next stage once every planned round is finished. */
function settle(s: TournamentState): void {
  while (isSession(s) && !s.rounds.some((r) => r.status === "active")) {
    const stage = s.stage as "session1" | "session2";
    if (started(s).filter((r) => r.stage === stage).length < s.settings.rounds[stage]) {
      if (!nextDraft(s)) refreshDrafts(s, false);
      return;
    }
    s.rounds = s.rounds.filter((r) => r.status !== "draft");
    if (stage === "session1") s.stage = "session2";
    else {
      s.stage = "pool_review";
      rebuildPools(s);
    }
  }
}

/** Starts the next match on every free ladder court where everyone is here and not playing elsewhere. */
function advanceLadder(s: TournamentState, now: number): void {
  if (s.stage !== "ladder" || s.paused) return;
  for (const pool of s.pools) {
    if (s.rounds.some((r) => r.pool === pool.rank && r.status === "active")) continue;
    const next = nextDraft(s, pool.rank);
    if (!next || missingPlayers(next, s.players).length) continue;
    const elsewhere = busy(s);
    if (onCourt(next).some((pid) => elsewhere.has(pid))) continue;
    next.status = "active";
    next.startedAt = now;
  }
}

/** Redraws a lower pool's remaining matches after someone joins or leaves. */
function redrawPool(s: TournamentState, pool: Pool): void {
  const here = pool.players.filter((pid) => player(s, pid).status !== "withdrawn");
  if (here.length < 2 * s.settings.teamSize) return;
  const mine = (r: LiveRound) => r.stage === "ladder" && r.pool === pool.rank;
  const remaining = s.rounds.filter((r) => mine(r) && r.status === "draft").length;
  s.rounds = s.rounds.filter((r) => !(mine(r) && r.status === "draft"));
  const history = started(s).filter((r) => r.stage !== "ladder" || mine(r));
  const drafted = draftSession(
    {
      players: here.map((pid) => ({ ...player(s, pid), status: "checked_in" })),
      history, nets: 1, teamSize: s.settings.teamSize, stage: "ladder", pool: pool.rank, seed: nextSeed(s),
    },
    remaining,
    history.filter(mine).length + 1,
  );
  for (const r of drafted) {
    s.rounds.push(asDraft(s, { ...r, matches: r.matches.map((m) => ({ ...m, court: pool.court })) }));
  }
}

function setStatus(s: TournamentState, playerId: PlayerId, status: RosterPlayer["status"]): void {
  const p = player(s, playerId);
  if (p.status === status) return;
  if (status === "checked_in") {
    const updated = checkIn(s.players, playerId, started(s)).find((x) => x.id === playerId)!;
    p.byeCredit = updated.byeCredit;
  }
  p.status = status;
  if (s.stage === "pool_review") rebuildPools(s);
  if (isSession(s)) {
    const next = nextDraft(s);
    refreshDrafts(s, !(status === "withdrawn" && next && onCourt(next).includes(playerId)));
  }
  const pool = s.stage === "ladder" && s.pools.find((x) => x.players.includes(playerId));
  if (status === "withdrawn" && pool && (pool.rank > 1 || s.pools.length === 1)) redrawPool(s, pool);
}

const matchOn = (r: LiveRound, court: number) =>
  r.matches.find((m) => m.court === court) ?? fail("That court isn't used in this round.");

const dropDispute = (s: TournamentState, rid: string, court: number) => {
  if (s.disputes) s.disputes = s.disputes.filter((d) => d.roundId !== rid || d.court !== court);
};

function closeRound(s: TournamentState, r: LiveRound): void {
  if (r.status === "active" && r.matches.every((m) => m.score || m.voided)) {
    r.status = "done";
    settle(s);
  }
}

export function applyCommand(before: TournamentState, c: Command, now: number): TournamentState {
  const s = structuredClone(before);
  const early = s.stage === "setup" || s.stage === "checkin";

  switch (c.type) {
    case "updateSettings": {
      const next = c.settings;
      if (!early) {
        need(isSession(s), "Settings can't change once the pools are formed.");
        need(
          next.teamSize === s.settings.teamSize && next.target === s.settings.target && next.cap === s.settings.cap,
          "Team size and scoring can't change after the first draw.",
        );
        for (const stage of ["session1", "session2"] as const) {
          const begun = started(s).filter((r) => r.stage === stage).length;
          need(next.rounds[stage] >= begun, `${begun} rounds have already started in that session.`);
          const over = s.stage === "session2" && stage === "session1";
          need(!over || next.rounds[stage] === s.settings.rounds[stage], "Session 1 is already finished.");
        }
      }
      need(next.startTime === s.settings.startTime || !started(s).length, "Play has started, so the start time can't change.");
      const redraw = next.nets !== s.settings.nets;
      const { session1, session2 } = s.settings.rounds;
      const resized = next.rounds.session1 !== session1 || next.rounds.session2 !== session2;
      s.settings = next;
      // Players may have seen the later draws, so a change to times or the ladder leaves them alone.
      if (redraw || resized) refreshDrafts(s, !redraw);
      settle(s);
      break;
    }
    case "addPlayers": {
      need(s.stage !== "complete", "This tournament is finished.");
      const taken = new Set(s.players.map((p) => p.name.toLowerCase()));
      for (const name of c.names) {
        need(!taken.has(name.toLowerCase()), `"${name}" is already on the roster. Add an initial to tell them apart.`);
        taken.add(name.toLowerCase());
        s.players.push({ id: `p${++s.counter}`, name, status: "expected", byeCredit: 0 });
      }
      need(s.players.length <= 150, "That's too many players.");
      break;
    }
    case "renamePlayer": {
      const clash = s.players.some((p) => p.id !== c.playerId && p.name.toLowerCase() === c.name.toLowerCase());
      need(!clash, `"${c.name}" is already on the roster.`);
      player(s, c.playerId).name = c.name;
      break;
    }
    case "removePlayer":
      player(s, c.playerId);
      need(early, "Play has started, so mark them as left for the day instead.");
      s.players = s.players.filter((p) => p.id !== c.playerId);
      break;
    case "createLinks":
      break; // Saving fills in any link that is missing.
    case "replaceLink":
      delete player(s, c.playerId).token;
      break;
    case "dismissDispute":
      dropDispute(s, c.roundId, c.court);
      break;
    case "setStatus":
      need(s.stage !== "setup", "Open check-in first.");
      need(s.stage !== "complete", "This tournament is finished.");
      setStatus(s, c.playerId, c.status);
      break;
    case "openCheckIn":
      need(s.stage === "setup", "Check-in is already open.");
      s.stage = "checkin";
      break;
    case "startSession1": {
      need(s.stage === "checkin", "Session 1 has already been drawn.");
      const min = 2 * s.settings.teamSize;
      need(checkedIn(s).length >= min, `At least ${min} players need to check in first.`);
      s.stage = "session1";
      refreshDrafts(s, false);
      break;
    }
    case "redraw":
      need(isSession(s), "There's no round to redraw.");
      refreshDrafts(s, false, c.checkedInOnly);
      need(nextDraft(s), "There aren't enough players for a match yet.");
      break;
    case "swapPlayers": {
      const r = round(s, c.roundId);
      need(r.status === "draft" && r.stage !== "ladder", "Only session rounds that haven't started can be changed.");
      need(r.rev === c.rev, "The draw changed. Check it again.");
      const has = (pid: PlayerId) => onCourt(r).includes(pid) || r.byes.some((b) => b.playerId === pid);
      need(c.a !== c.b && has(c.a) && has(c.b), "Pick two different players from this round.");
      const swap = (pid: PlayerId) => (pid === c.a ? c.b : pid === c.b ? c.a : pid);
      for (const m of r.matches) {
        m.teamA = m.teamA.map(swap);
        m.teamB = m.teamB.map(swap);
      }
      r.byes = r.byes.map((b) => {
        const pid = swap(b.playerId);
        if (pid === b.playerId) return b;
        return { playerId: pid, reason: player(s, pid).status === "checked_in" ? "rotation" : "not_checked_in" };
      });
      r.rev = ++s.counter;
      refreshDrafts(s, true);
      break;
    }
    case "startRound": {
      const r = round(s, c.roundId);
      need(r.status === "draft", "That round has already started.");
      need(r.stage !== "ladder", "Ladder matches start by themselves.");
      need(!s.rounds.some((x) => x.status === "active"), "Finish the current round first.");
      need(r === nextDraft(s) && r.rev === c.rev, "The draw changed. Check it again.");
      const plan = proposeSubs(s, r);
      if (plan.missing.length) {
        need(!plan.unfilled.length, "There aren't enough people to step in. Wait, or redraw with who's here.");
        const same = plan.forfeits.length === c.subs.length && plan.forfeits.every((f) =>
          c.subs.some((x) => x.missing === f.missing && x.substitute === f.substitute));
        need(same, "The substitutions changed. Check them again.");
        r.matches = plan.round.matches;
        r.byes = plan.round.byes;
        s.forfeits.push(...plan.forfeits);
        for (const pid of plan.missing) if (player(s, pid).status === "expected") player(s, pid).status = "away";
      } else {
        need(!c.subs.length, "Everyone is here now. Check the round again.");
      }
      // Arrivals who weren't needed sit this one out without it counting against anyone.
      const listed = new Set([...onCourt(r), ...r.byes.map((b) => b.playerId)]);
      for (const p of checkedIn(s)) if (!listed.has(p.id)) r.byes.push({ playerId: p.id, reason: "not_checked_in" });
      r.status = "active";
      r.startedAt = now;
      // Later draws assumed the original line-up. Otherwise leave them, as players may have seen them.
      if (plan.missing.length) refreshDrafts(s, false);
      break;
    }
    case "undoStart": {
      const r = round(s, c.roundId);
      need(r.status === "active" && r.stage !== "ladder", "Only a session round in play can be undone.");
      need(r.matches.every((m) => !m.score && !m.voided), "Scores are already in for this round.");
      r.status = "draft";
      delete r.startedAt;
      r.rev = ++s.counter;
      refreshDrafts(s, true);
      break;
    }
    case "substitute": {
      const r = round(s, c.roundId);
      const match = r.matches.find((m) => [...m.teamA, ...m.teamB].includes(c.missing));
      need(match, "That player isn't in this match.");
      need(r.status === "active" || r.stage === "ladder", "Start the round to replace missing players.");
      need(r.status !== "done" && !match.score && !match.voided, "This match is already finished.");
      need(subCandidates(s, r).includes(c.substitute), "That player can't step in right now.");
      const swap = (pid: PlayerId) => (pid === c.missing ? c.substitute : pid);
      match.teamA = match.teamA.map(swap);
      match.teamB = match.teamB.map(swap);
      r.byes = r.byes.filter((b) => b.playerId !== c.substitute);
      r.byes.push({ playerId: c.missing, reason: "forfeited" });
      s.forfeits.push({
        stage: r.stage, round: r.number, ...(r.pool === undefined ? {} : { pool: r.pool }),
        court: match.court, missing: c.missing, substitute: c.substitute,
      });
      if (player(s, c.missing).status !== "withdrawn") player(s, c.missing).status = "away";
      break;
    }
    case "score": {
      const r = round(s, c.roundId);
      need(r.status !== "draft", "That match hasn't started.");
      const problem = scoreError(c, s.settings);
      need(!problem, problem ?? "");
      const m = matchOn(r, c.court);
      m.score = { a: c.a, b: c.b, ...(c.timeExpired ? { timeExpired: true } : {}) };
      delete m.voided;
      dropDispute(s, r.id, c.court);
      closeRound(s, r);
      break;
    }
    case "voidMatch": {
      const r = round(s, c.roundId);
      need(r.status !== "draft", "That match hasn't started.");
      matchOn(r, c.court).voided = true;
      dropDispute(s, r.id, c.court);
      closeRound(s, r);
      break;
    }
    case "rebuildPools":
      need(s.stage === "pool_review", "Pools can only change before the ladder starts.");
      rebuildPools(s);
      break;
    case "swapPools": {
      need(s.stage === "pool_review", "Pools can only change before the ladder starts.");
      const [x, y] = [c.a, c.b].map((pid) => s.pools.find((p) => p.players.includes(pid)));
      need(x && y && x !== y, "Pick two players from different pools.");
      x.players = x.players.map((pid) => (pid === c.a ? c.b : pid));
      y.players = y.players.map((pid) => (pid === c.b ? c.a : pid));
      break;
    }
    case "startLadder": {
      need(s.stage === "pool_review", "The ladder has already started.");
      need(s.pools.length, `At least ${2 * s.settings.teamSize} players need to be checked in.`);
      const credits = new Map(s.players.map((p) => [p.id, p.byeCredit]));
      const history = sessionRounds(s);
      for (const pool of s.pools) {
        const drafted = draftLadder(pool, s.settings.rounds.ladder, s.settings.teamSize, nextSeed(s), history, credits);
        s.rounds.push(...drafted.map((r) => asDraft(s, r)));
      }
      s.stage = "ladder";
      break;
    }
    case "addToPool": {
      need(s.stage === "ladder", "The ladder hasn't started.");
      need(player(s, c.playerId).status === "checked_in", "Check them in first.");
      need(!s.pools.some((p) => p.players.includes(c.playerId)), "They're already in a pool.");
      const pool = s.pools.find((p) => p.rank === c.pool);
      need(pool, "That pool doesn't exist.");
      need(pool.rank > 1 || s.pools.length === 1, "Late arrivals can't join the top pool.");
      pool.players.push(c.playerId);
      redrawPool(s, pool);
      break;
    }
    case "endPool":
      need(s.stage === "ladder", "The ladder hasn't started.");
      s.rounds = s.rounds.filter((r) => !(r.status === "draft" && r.pool === c.pool));
      break;
    case "setPaused":
      s.paused = c.paused;
      break;
    case "finish":
      need(s.stage === "ladder", "The ladder hasn't been played yet.");
      need(s.rounds.every((r) => r.status === "done"), "Some ladder matches still need a score.");
      s.stage = "complete";
      break;
  }
  advanceLadder(s, now);
  return s;
}
