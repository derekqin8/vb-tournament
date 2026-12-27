import type { Stage } from "../engine";
import type { Settings, TournamentState } from "./state";

/** Before play: a time on the venue's clock. Once play begins: a moment, worked out from the actual pace. */
export type ExpectedTime = { clock: string } | { at: number };

type Slot = { stage: Stage; number: number; pool?: number };
type Timing = Pick<Settings, "rounds" | "timeCapMinutes" | "changeoverMinutes" | "breakMinutes">;

/** Minutes from the start of play until a round begins. Half the break time comes before session 2, the rest before the ladder. */
export function plannedOffset(t: Timing, { stage, number }: Slot): number {
  const { session1, session2 } = t.rounds;
  const [before, rest] = {
    session1: [0, 0],
    session2: [session1, Math.floor(t.breakMinutes / 2)],
    ladder: [session1 + session2, t.breakMinutes],
  }[stage];
  return (before + number - 1) * (t.timeCapMinutes + t.changeoverMinutes) + rest;
}

/** "09:00" and 75 give "10:15 AM". */
export function clockAfter(start: string, minutes: number): string {
  const [h, m] = start.split(":").map(Number);
  const total = (h * 60 + m + minutes) % (24 * 60);
  const hour = Math.floor(total / 60);
  return `${hour % 12 || 12}:${String(total % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** The round after this one, which may open the next stage. */
export function afterRound(s: TournamentState, r: Slot): Slot {
  if (r.stage === "ladder" || r.number < s.settings.rounds[r.stage]) return { ...r, number: r.number + 1 };
  return { stage: r.stage === "session1" ? "session2" : "ladder", number: 1 };
}

/** When a round that hasn't started should begin. Nothing if there's no start time and no play yet. */
export function expectedTime(s: TournamentState, r: Slot, now: number): ExpectedTime | undefined {
  const offset = (x: Slot) => plannedOffset(s.settings, x);
  const begun = s.rounds.filter((x) => x.startedAt !== undefined);
  // Ladder courts run at their own pace.
  const samePool = begun.filter((x) => x.stage === "ladder" && x.pool === r.pool);
  const line = r.stage === "ladder" && samePool.length ? samePool : begun.filter((x) => x.stage !== "ladder");
  if (!line.length) {
    const start = s.settings.startTime;
    return start ? { clock: clockAfter(start, offset(r)) } : undefined;
  }
  const last = line.reduce((a, b) => (offset(b) > offset(a) ? b : a));
  const planned = (x: Slot) => last.startedAt! + (offset(x) - offset(last)) * 60_000;
  // When play runs over, everything still to come moves back with it.
  const earliest = now + (last.status === "active" ? s.settings.changeoverMinutes * 60_000 : 0);
  const late = Math.max(0, earliest - planned(afterRound(s, last)));
  return { at: planned(r) + late };
}
