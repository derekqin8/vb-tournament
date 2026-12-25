/** What a new tournament starts with. Every value can be changed per tournament. */
export const DEFAULT_EVENT = {
  players: 36,
  nets: 4,
  teamSize: 3,
  /** 12 of 36 sit out each round, so 9 session rounds give everyone exactly 6 games. */
  rounds: { session1: 5, session2: 4, ladder: 3 },
  timeCapMinutes: 20,
  changeoverMinutes: 5,
  breakMinutes: 20,
} as const;

export function courtsUsed(players: number, nets: number, teamSize: number): number {
  return Math.min(nets, Math.floor(players / (2 * teamSize)));
}

export function byesPerRound(players: number, nets: number, teamSize: number): number {
  return players - 2 * teamSize * courtsUsed(players, nets, teamSize);
}

/** More than a quarter of players sitting out every round. */
export function tooManyByes(players: number, nets: number, teamSize: number): boolean {
  return byesPerRound(players, nets, teamSize) / players > 0.25;
}

/** Fewer matches than this and some top-pool players can never be separated. */
export function minLadderMatches(teamSize: number): number {
  return Math.ceil(Math.log2(2 * teamSize));
}

export interface DayPlan {
  rounds: number;
  session1: number;
  session2: number;
  ladder: number;
  /** False when there isn't time for two rounds per session plus the minimum ladder. */
  fits: boolean;
}

export function planDay(opts: {
  totalMinutes: number;
  breakMinutes: number;
  timeCapMinutes: number;
  changeoverMinutes: number;
  teamSize: number;
}): DayPlan {
  const slot = opts.timeCapMinutes + opts.changeoverMinutes;
  const rounds = Math.max(0, Math.floor((opts.totalMinutes - opts.breakMinutes) / slot));
  const ladder = Math.max(minLadderMatches(opts.teamSize), Math.floor(rounds / 3));
  const sessions = Math.max(0, rounds - ladder);
  return {
    rounds,
    session1: Math.ceil(sessions / 2),
    session2: Math.floor(sessions / 2),
    ladder,
    fits: sessions >= 4,
  };
}
