import { courtsUsed } from "./planning";
import { average } from "./rating";
import { createRng, shuffled } from "./rng";
import { drawTeams } from "./teams";
import type { Forfeit, Player, PlayerId, Ratings, Round, Stage } from "./types";

/** Fair-share byes so far: rounds sat out in rotation plus any check-in credit. */
export function byeCounts(players: readonly Player[], rounds: readonly Round[]): Map<PlayerId, number> {
  const counts = new Map(players.map((p) => [p.id, p.byeCredit]));
  for (const bye of rounds.flatMap((r) => r.byes)) {
    if (bye.reason === "rotation" && counts.has(bye.playerId)) {
      counts.set(bye.playerId, counts.get(bye.playerId)! + 1);
    }
  }
  return counts;
}

/** Rounds in a row each player has just sat out in rotation. */
export function currentWaits(rounds: readonly Round[]): Map<PlayerId, number> {
  const waits = new Map<PlayerId, number>();
  for (const round of rounds) {
    for (const m of round.matches) for (const id of [...m.teamA, ...m.teamB]) waits.delete(id);
    for (const b of round.byes) {
      if (b.reason === "rotation") waits.set(b.playerId, (waits.get(b.playerId) ?? 0) + 1);
    }
  }
  return waits;
}

/** Marks a player as here, crediting them up to the median byes of those already here. */
export function checkIn(players: readonly Player[], id: PlayerId, rounds: readonly Round[]): Player[] {
  const counts = byeCounts(players, rounds);
  const others = players
    .filter((p) => p.status === "checked_in" && p.id !== id)
    .map((p) => counts.get(p.id)!)
    .sort((a, b) => a - b);
  const median = others.length ? others[Math.floor((others.length - 1) / 2)] : 0;
  return players.map((p) =>
    p.id === id && p.status !== "checked_in"
      ? {
          ...p,
          status: "checked_in",
          byeCredit: p.byeCredit + Math.max(0, median - counts.get(id)!),
        }
      : p,
  );
}

export interface DraftOptions {
  players: readonly Player[];
  /** Earlier rounds, including drafted ones that haven't been played. */
  history: readonly Round[];
  nets: number;
  teamSize: number;
  stage: Stage;
  number: number;
  seed: number;
  pool?: number;
  /** Balance teams by these ratings (session 2). */
  ratings?: Ratings;
  /** Ignore players who haven't arrived, using fewer courts if necessary. */
  checkedInOnly?: boolean;
  restarts?: number;
}

/** Drafts one round, or returns null when there aren't enough players for a match. */
export function draftRound(o: DraftOptions): Round | null {
  const rng = createRng(o.seed);
  const present = o.players.filter((p) => p.status === "checked_in");
  const expected = o.checkedInOnly ? [] : o.players.filter((p) => p.status === "expected");
  const total = present.length + expected.length;
  const courts = courtsUsed(total, o.nets, o.teamSize);
  if (courts === 0) return null;

  const byesNeeded = total - courts * 2 * o.teamSize;
  const counts = byeCounts(o.players, o.history);
  const waits = currentWaits(o.history);

  const expectedOrder = shuffled(expected, rng);
  // Fewest byes sit first, then whoever has waited least. This works like a queue: games stay
  // within one of each other and nobody waits longer than the numbers force.
  const presentOrder = shuffled(present, rng).sort(
    (x, y) =>
      counts.get(x.id)! - counts.get(y.id)! ||
      (waits.get(x.id) ?? 0) - (waits.get(y.id) ?? 0),
  );
  const expectedOff = expectedOrder.slice(0, byesNeeded);
  const presentOff = presentOrder.slice(0, byesNeeded - expectedOff.length);
  const playing = [
    ...expectedOrder.slice(expectedOff.length),
    ...presentOrder.slice(presentOff.length),
  ].map((p) => p.id);

  return {
    stage: o.stage,
    number: o.number,
    ...(o.pool === undefined ? {} : { pool: o.pool }),
    matches: drawTeams(playing, o.teamSize, o.history, rng, {
      ratings: o.ratings,
      restarts: o.restarts,
    }),
    byes: [
      ...expectedOff.map((p) => ({ playerId: p.id, reason: "not_checked_in" as const })),
      ...presentOff.map((p) => ({ playerId: p.id, reason: "rotation" as const })),
    ],
    seed: o.seed,
  };
}

/** Drafts several rounds in advance (session 1). Stops early if a round can't be filled. */
export function draftSession(o: Omit<DraftOptions, "number">, rounds: number, firstNumber = 1): Round[] {
  const out: Round[] = [];
  for (let i = 0; i < rounds; i++) {
    const round = draftRound({
      ...o,
      history: [...o.history, ...out],
      number: firstNumber + i,
      seed: (o.seed + i * 7919) >>> 0,
    });
    if (!round) break;
    out.push(round);
  }
  return out;
}

/** Everyone due to play who isn't checked in. A round can't start until this is empty. */
export function missingPlayers(round: Round, players: readonly Player[]): PlayerId[] {
  const here = new Set(players.filter((p) => p.status === "checked_in").map((p) => p.id));
  return round.matches.flatMap((m) => [...m.teamA, ...m.teamB]).filter((id) => !here.has(id));
}

export interface SubstitutionResult {
  round: Round;
  forfeits: Forfeit[];
  /** Nobody was available: wait, redraw with fewer courts, or (top pool) name a substitute. */
  unfilled: PlayerId[];
}

/**
 * Proposes checked-in players who are sitting out as replacements, most byes first.
 * The caller marks the missing players away once an admin confirms.
 */
export function substituteMissing(
  round: Round,
  missing: readonly PlayerId[],
  players: readonly Player[],
  history: readonly Round[],
  /** Breaks ties by keeping team averages close (session 2). */
  ratings?: Ratings,
): SubstitutionResult {
  const next: Round = {
    ...round,
    matches: round.matches.map((m) => ({ ...m, teamA: [...m.teamA], teamB: [...m.teamB] })),
    byes: [...round.byes],
  };
  const gone = new Set(missing);
  const here = new Set(players.filter((p) => p.status === "checked_in").map((p) => p.id));
  const counts = byeCounts(players, history);
  let bench = shuffled(
    round.byes.map((b) => b.playerId).filter((id) => here.has(id) && !gone.has(id)),
    createRng(round.seed ^ 0x5bd1e995),
  );
  const forfeits: Forfeit[] = [];
  const unfilled: PlayerId[] = [];

  for (const id of missing) {
    const match = next.matches.find((m) => m.teamA.includes(id) || m.teamB.includes(id));
    if (!match) continue;
    if (bench.length === 0) {
      unfilled.push(id);
      continue;
    }
    const team = match.teamA.includes(id) ? match.teamA : match.teamB;
    const other = team === match.teamA ? match.teamB : match.teamA;
    const slot = team.indexOf(id);
    const gap = (candidate: PlayerId) =>
      ratings
        ? Math.abs(average(team.with(slot, candidate), ratings) - average(other, ratings))
        : 0;
    const [substitute] = [...bench].sort(
      (x, y) => counts.get(y)! - counts.get(x)! || gap(x) - gap(y),
    );
    team[slot] = substitute;
    bench = bench.filter((b) => b !== substitute);
    next.byes = next.byes.filter((b) => b.playerId !== substitute);
    next.byes.push({ playerId: id, reason: "forfeited" });
    forfeits.push({
      stage: round.stage,
      round: round.number,
      ...(round.pool === undefined ? {} : { pool: round.pool }),
      court: match.court,
      missing: id,
      substitute,
    });
  }
  return { round: next, forfeits, unfilled };
}
