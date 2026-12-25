import { createRng, shuffled } from "./rng";
import { countsForResults, START_RATING } from "./rating";
import type { Forfeit, PlayerId, Pool, Ratings, Round } from "./types";

export interface PlayerRecord {
  wins: number;
  losses: number;
  /** Matches missed in the ladder. Included in losses. */
  forfeits: number;
  pointDiff: number;
}

export const played = (r: PlayerRecord): number => r.wins + r.losses;
export const winPct = (r: PlayerRecord): number => (played(r) ? r.wins / played(r) : 0);
export const avgDiff = (r: PlayerRecord): number => (played(r) ? r.pointDiff / played(r) : 0);

export function computeRecords(
  playerIds: readonly PlayerId[],
  rounds: readonly Round[],
): Map<PlayerId, PlayerRecord> {
  const records = new Map<PlayerId, PlayerRecord>(
    playerIds.map((id) => [id, { wins: 0, losses: 0, forfeits: 0, pointDiff: 0 }]),
  );
  for (const m of rounds.flatMap((r) => r.matches).filter(countsForResults)) {
    const diff = m.score!.a - m.score!.b;
    for (const [team, d] of [[m.teamA, diff], [m.teamB, -diff]] as const) {
      for (const id of team) {
        const r = records.get(id);
        if (!r) continue;
        r.pointDiff += d;
        if (d > 0) r.wins++;
        else r.losses++;
      }
    }
  }
  return records;
}

/** Elo, then win percentage, then average point differential, then a random draw. */
export function rankForPools(
  playerIds: readonly PlayerId[],
  rounds: readonly Round[],
  ratings: Ratings,
  seed: number,
): PlayerId[] {
  const rec = computeRecords(playerIds, rounds);
  const elo = (id: PlayerId) => ratings.get(id) ?? START_RATING;
  return shuffled(playerIds, createRng(seed)).sort(
    (x, y) =>
      elo(y) - elo(x) ||
      winPct(rec.get(y)!) - winPct(rec.get(x)!) ||
      avgDiff(rec.get(y)!) - avgDiff(rec.get(x)!),
  );
}

export interface PoolStanding {
  playerId: PlayerId;
  /** Shared by players who can't be separated. */
  place: number;
  record: PlayerRecord;
}

/** Only pool members are ranked, so a substitute from another pool can't win it. */
export function rankPool(
  pool: Pool,
  ladderRounds: readonly Round[],
  forfeits: readonly Forfeit[],
  finalRatings: Ratings,
): PoolStanding[] {
  const rounds = ladderRounds.filter((r) => r.stage === "ladder" && r.pool === pool.rank);
  const records = computeRecords(pool.players, rounds);
  for (const f of forfeits) {
    if (f.stage !== "ladder" || f.pool !== pool.rank) continue;
    const match = rounds
      .find((r) => r.number === f.round)
      ?.matches.find((m) => m.court === f.court);
    const r = records.get(f.missing);
    // The loss lands when the match is played, and never for a voided match.
    if (!r || !match || !countsForResults(match)) continue;
    r.losses++;
    r.forfeits++;
  }
  const elo = (id: PlayerId) => finalRatings.get(id) ?? START_RATING;
  const compare = (x: PlayerId, y: PlayerId) =>
    winPct(records.get(y)!) - winPct(records.get(x)!) ||
    avgDiff(records.get(y)!) - avgDiff(records.get(x)!) ||
    elo(y) - elo(x);
  const order = [...pool.players].sort(compare);
  const out: PoolStanding[] = [];
  order.forEach((playerId, i) => {
    const tied = i > 0 && compare(order[i - 1], playerId) === 0;
    out.push({ playerId, place: tied ? out[i - 1].place : i + 1, record: records.get(playerId)! });
  });
  return out;
}
