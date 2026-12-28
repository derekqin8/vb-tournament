import { DEFAULT_EVENT, type Forfeit, type Player, type Pool, type Round, type Stage } from "../engine";

export type EventStage = "setup" | "checkin" | "session1" | "session2" | "pool_review" | "ladder" | "complete";

export interface Settings {
  /** When the first round begins on the venue's clock, as "HH:MM". */
  startTime?: string;
  nets: number;
  teamSize: number;
  target: number;
  cap: number;
  timeCapMinutes: number;
  changeoverMinutes: number;
  breakMinutes: number;
  rounds: { session1: number; session2: number; ladder: number };
}

export interface RosterPlayer extends Player {
  name: string;
  /** The secret in this player's personal link. The server fills it in when it saves. */
  token?: string;
}

/** A score a player entered that doesn't match the one already saved. */
export interface Dispute {
  roundId: string;
  court: number;
  playerId: string;
  a: number;
  b: number;
  timeExpired?: boolean;
}

export interface LiveRound extends Round {
  id: string;
  status: "draft" | "active" | "done";
  /** Changes whenever the draw does, so nobody starts a draw they haven't seen. */
  rev: number;
  startedAt?: number;
}

export interface TournamentState {
  stage: EventStage;
  settings: Settings;
  players: RosterPlayer[];
  rounds: LiveRound[];
  forfeits: Forfeit[];
  disputes?: Dispute[];
  pools: Pool[];
  /** The pools as the app first formed them, to spot corrections that would change them. */
  autoPools: Pool[];
  /** Stops ladder courts from moving on by themselves. */
  paused: boolean;
  seed: number;
  counter: number;
}

export const DEFAULT_SETTINGS: Settings = {
  nets: DEFAULT_EVENT.nets,
  teamSize: DEFAULT_EVENT.teamSize,
  target: 21,
  cap: 25,
  timeCapMinutes: DEFAULT_EVENT.timeCapMinutes,
  changeoverMinutes: DEFAULT_EVENT.changeoverMinutes,
  breakMinutes: DEFAULT_EVENT.breakMinutes,
  rounds: { ...DEFAULT_EVENT.rounds },
};

export function newTournament(seed: number, settings: Settings = DEFAULT_SETTINGS): TournamentState {
  return {
    stage: "setup", settings: structuredClone(settings), players: [], rounds: [], forfeits: [],
    pools: [], autoPools: [], paused: false, seed, counter: 0,
  };
}

export const roundId = (stage: Stage, number: number, pool?: number): string =>
  pool === undefined ? `${stage}-${number}` : `${stage}-${pool}-${number}`;
