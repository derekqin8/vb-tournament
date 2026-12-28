import type { Command } from "./commands";
import type { TournamentState } from "./state";

export const STAGE_NAMES: Record<TournamentState["stage"], string> = {
  setup: "Setup", checkin: "Check-in", session1: "Session 1", session2: "Session 2",
  pool_review: "Pool review", ladder: "Ladder", complete: "Finished",
};
export const STATUS_NAMES = {
  expected: "Not here yet", checked_in: "Checked in", away: "Away", withdrawn: "Left for the day",
} as const;

export function roundName(r: { stage: string; number: number; pool?: number }): string {
  if (r.stage === "ladder") return `Pool ${r.pool}, match ${r.number}`;
  return `${r.stage === "session1" ? "Session 1" : "Session 2"}, round ${r.number}`;
}

/** One line for the change history. */
export function describeCommand(before: TournamentState, after: TournamentState, c: Command): string {
  const name = (id: string) => [...after.players, ...before.players].find((p) => p.id === id)?.name ?? "Someone";
  const where = (id: string) => {
    const r = [...before.rounds, ...after.rounds].find((x) => x.id === id);
    return r ? roundName(r) : id;
  };
  switch (c.type) {
    case "updateSettings": return "Changed the settings";
    case "addPlayers": return c.names.length === 1 ? `Added ${c.names[0]}` : `Added ${c.names.length} players`;
    case "renamePlayer": return `Renamed ${before.players.find((p) => p.id === c.playerId)?.name} to ${c.name}`;
    case "removePlayer": return `Removed ${name(c.playerId)}`;
    case "setStatus": return `${name(c.playerId)}: ${STATUS_NAMES[c.status].toLowerCase()}`;
    case "createLinks": return "Created player links";
    case "replaceLink": return `Replaced the link for ${name(c.playerId)}`;
    case "dismissDispute": return `${where(c.roundId)}, court ${c.court}: kept the saved score`;
    case "openCheckIn": return "Opened check-in";
    case "startSession1": return "Drew session 1";
    case "redraw": return c.checkedInOnly ? "Redrew the next round with who's here" : "Redrew the next round";
    case "swapPlayers": return `${where(c.roundId)}: swapped ${name(c.a)} and ${name(c.b)}`;
    case "startRound": {
      const subs = c.subs.map((x) => `${name(x.substitute)} for ${name(x.missing)}`).join(", ");
      return `${where(c.roundId)}: started${subs ? ` with ${subs}` : ""}`;
    }
    case "undoStart": return `${where(c.roundId)}: undid the start`;
    case "substitute": return `${where(c.roundId)}: ${name(c.substitute)} in for ${name(c.missing)}`;
    case "score": {
      const old = before.rounds.find((r) => r.id === c.roundId)?.matches.find((m) => m.court === c.court);
      const was = old?.voided ? " (was void)" : old?.score ? ` (was ${old.score.a}-${old.score.b})` : "";
      return `${where(c.roundId)}, court ${c.court}: ${c.a}-${c.b}${was}`;
    }
    case "voidMatch": return `${where(c.roundId)}, court ${c.court}: voided`;
    case "rebuildPools": return "Rebuilt the pools";
    case "swapPools": return `Swapped the pools of ${name(c.a)} and ${name(c.b)}`;
    case "startLadder": return "Started the ladder";
    case "addToPool": return `Added ${name(c.playerId)} to pool ${c.pool}`;
    case "endPool": return `Ended pool ${c.pool} early`;
    case "setPaused": return c.paused ? "Paused the ladder" : "Resumed the ladder";
    case "finish": return "Finished the tournament";
  }
}
