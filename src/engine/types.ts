export type PlayerId = string;
export type PlayerStatus = "expected" | "checked_in" | "away" | "withdrawn";
export type Stage = "session1" | "session2" | "ladder";

export interface Player {
  id: PlayerId;
  status: PlayerStatus;
  /** Byes credited at check-in so late arrivals neither sit at once nor get extra play. */
  byeCredit: number;
}

export interface Score {
  a: number;
  b: number;
  /** The time cap ended the match before the target score was reached. */
  timeExpired?: boolean;
}

export interface Match {
  court: number;
  teamA: PlayerId[];
  teamB: PlayerId[];
  score?: Score;
  voided?: boolean;
}

/** Only "rotation" byes count towards a player's fair share of sitting out. */
export type ByeReason = "rotation" | "not_checked_in" | "forfeited";

export interface Round {
  stage: Stage;
  number: number;
  /** Ladder only. 1 is the top pool. */
  pool?: number;
  matches: Match[];
  byes: { playerId: PlayerId; reason: ByeReason }[];
  seed: number;
}

export interface Forfeit {
  stage: Stage;
  round: number;
  pool?: number;
  court: number;
  missing: PlayerId;
  substitute: PlayerId;
}

export interface Pool {
  /** 1 is the top pool. */
  rank: number;
  court: number;
  players: PlayerId[];
}

export type Ratings = Map<PlayerId, number>;
