"use client";

import { useState, type ReactNode } from "react";
import { byesPerRound, courtsUsed, minLadderMatches, planDay, tooManyByes } from "../engine";
import type { Settings } from "../tournament/state";
import { clockAfter, plannedOffset } from "../tournament/times";
import { Problem, useCommand } from "./command";
import { Hint } from "./hint";

type Path = Exclude<keyof Settings, "rounds" | "startTime"> | keyof Settings["rounds"];

const HINTS: Record<Path | "startTime" | "planned" | "hours", string> = {
  startTime: "When the first match begins, so have players arrive earlier to check in. Every other round is timed from this. Once play starts, expected times follow how the day is actually going, and this can't change.",
  nets: "Courts you can play on at once. More nets means fewer people sit out each round. It also sets the number of ladder pools, one per net. A net stays empty if there aren't enough players for a match on it.",
  teamSize: "3 means 3v3. Bigger teams mean fewer people sit out, but each player has less effect on the result. The top ladder pool is always two teams, so this sets its size too. It can't change once play starts.",
  planned: "Only used for the estimate below. Once there are names on the roster, it counts those instead.",
  target: "Points needed to win a match, leading by at least 2. A lower number makes matches shorter. It can't change once play starts.",
  cap: "The highest score a match can reach. The first team to get there wins, even by 1 point. Set it to the same number as Play to if you don't want win by 2. It can't change once play starts.",
  timeCapMinutes: "Sets the countdown shown during matches. The app doesn't stop play. When time is up, the team ahead wins, and you tick “Time ran out” when entering the score. It also sets how far apart rounds are.",
  changeoverMinutes: "Time between rounds for players to find their next court. It moves the expected time of every later round, and changes the suggested number of rounds.",
  breakMinutes: "All the breaks in the day added together. Half goes before session 2 and half before the ladder, and later rounds are timed around them. It also changes the suggested number of rounds.",
  session1: "Rounds with random teams. More rounds means more games and fairer rankings, but a longer day.",
  session2: "Rounds with teams balanced by results so far, so matches should be closer. When they end, players are ranked and sorted into ladder pools.",
  ladder: "Matches on each court after players are sorted into pools by skill. These decide the final places, and the best record in the top pool wins the tournament. Bigger teams need more rounds to separate players.",
  hours: "How long you have, including breaks. It suggests how many rounds fit, and nothing changes until you tap the suggestion. This number isn't saved.",
};

function Field({ name, label, children }: { name: keyof typeof HINTS; label: string; children: ReactNode }) {
  return (
    <div className="field small">
      <div className="label-row"><label htmlFor={`set-${name}`}>{label}</label><Hint id={`hint-${name}`} about={label}>{HINTS[name]}</Hint></div>
      {children}
    </div>
  );
}

export function SettingsForm({ id, settings, players: roster, begun, mode }: { id: string; settings: Settings; players: number; begun: boolean; mode: "all" | "some" | "none" }) {
  const [s, setS] = useState(settings);
  const [planned, setPlanned] = useState(roster || 36);
  const [hours, setHours] = useState(5.5);
  const [saved, setSaved] = useState(false);
  const { pending, error, send } = useCommand(id);

  const get = (k: Path): number => (k in s.rounds ? s.rounds[k as keyof Settings["rounds"]] : (s[k as keyof Settings] as number));
  const set = (k: Path, v: number) => {
    setSaved(false);
    setS(k in s.rounds ? { ...s, rounds: { ...s.rounds, [k]: v } } : { ...s, [k]: v });
  };
  const field = (k: Path, label: string, locked = false) => (
    <Field name={k} label={label}>
      <input id={`set-${k}`} aria-describedby={`hint-${k}`} type="number" inputMode="numeric" min={0} required disabled={mode === "none" || (locked && mode !== "all")}
        value={Number.isNaN(get(k)) ? "" : get(k)} onChange={(e) => set(k, e.target.valueAsNumber)} />
    </Field>
  );

  const total = s.rounds.session1 + s.rounds.session2 + s.rounds.ladder;
  const minutes = total * (s.timeCapMinutes + s.changeoverMinutes) + s.breakMinutes;
  const clock = (r: Parameters<typeof plannedOffset>[1]) => clockAfter(s.startTime!, plannedOffset(s, r));
  const courts = courtsUsed(planned, s.nets, s.teamSize);
  const off = byesPerRound(planned, s.nets, s.teamSize);
  const spots = (s.rounds.session1 + s.rounds.session2) * courts * 2 * s.teamSize;
  const plan = planDay({ totalMinutes: hours * 60, breakMinutes: s.breakMinutes, timeCapMinutes: s.timeCapMinutes, changeoverMinutes: s.changeoverMinutes, teamSize: s.teamSize });
  const min = minLadderMatches(s.teamSize);

  return (
    <form onSubmit={(e) => { e.preventDefault(); send({ type: "updateSettings", settings: s }, () => setSaved(true)); }}>
      <fieldset><legend>Courts and teams</legend><div className="grid">
        {field("nets", "Nets")}{field("teamSize", "Players per team", true)}
        <Field name="planned" label="Players expected">
          <input id="set-planned" aria-describedby="hint-planned" type="number" min={1} value={Number.isNaN(planned) ? "" : planned} disabled={roster > 0} onChange={(e) => setPlanned(e.target.valueAsNumber)} />
        </Field>
      </div></fieldset>
      <fieldset><legend>Times</legend><div className="grid">
        <Field name="startTime" label="Start time">
          <input id="set-startTime" aria-describedby="hint-startTime" type="time" disabled={mode === "none" || begun} value={s.startTime ?? ""}
            onChange={(e) => { setSaved(false); setS({ ...s, startTime: e.target.value || undefined }); }} />
        </Field>
        {field("changeoverMinutes", "Changeover (min)")}{field("breakMinutes", "Breaks in total (min)")}
      </div></fieldset>
      <fieldset><legend>Matches</legend><div className="grid">
        {field("target", "Play to", true)}{field("cap", "Point cap", true)}{field("timeCapMinutes", "Time limit (min)")}
      </div></fieldset>
      <fieldset><legend>Rounds</legend><div className="grid">
        {field("session1", "Session 1")}{field("session2", "Session 2")}{field("ladder", "Ladder")}
      </div>
      {mode === "all" && (
        <div className="row suggest">
          <Field name="hours" label="Hours available"><input id="set-hours" aria-describedby="hint-hours" type="number" min={1} max={14} step={0.5} value={Number.isNaN(hours) ? "" : hours} onChange={(e) => setHours(e.target.valueAsNumber)} /></Field>
          {plan.fits
            ? <button type="button" className="btn" onClick={() => { setSaved(false); setS({ ...s, rounds: { session1: plan.session1, session2: plan.session2, ladder: plan.ladder } }); }}>
                Use {plan.session1} / {plan.session2} / {plan.ladder}</button>
            : <p className="muted">Not enough time for a full event. Try a shorter time limit.</p>}
        </div>
      )}</fieldset>
      {minutes > 0 && (
        <div className={courts && !tooManyByes(planned, s.nets, s.teamSize) ? "preview" : "preview warn"} aria-live="polite">
          <p><strong>{Math.floor(minutes / 60)}h {minutes % 60}m</strong> for {total} rounds</p>
          {s.startTime
            ? <p>Session 1 at <strong>{clock({ stage: "session1", number: 1 })}</strong>, session 2 at <strong>{clock({ stage: "session2", number: 1 })}</strong>, ladder at <strong>{clock({ stage: "ladder", number: 1 })}</strong>, finished by <strong>{clockAfter(s.startTime, minutes)}</strong></p>
            : <p>Add a start time to see when each part of the day begins.</p>}
          {courts > 0 ? (
            <>
              <p><strong>{courts}</strong> {courts === 1 ? "court" : "courts"} in use, <strong>{off}</strong> of {planned} sitting out each round</p>
              <p>{spots % planned === 0 ? `Everyone plays ${spots / planned} games before the ladder` : `${Math.floor(spots / planned)} or ${Math.ceil(spots / planned)} games each before the ladder`}</p>
              {tooManyByes(planned, s.nets, s.teamSize) && <p>More than a third of players sit out each round. More nets or bigger teams would help.</p>}
            </>
          ) : <p>At least {2 * s.teamSize} players are needed for a match.</p>}
          {s.rounds.ladder < min && <p>The ladder needs at least {min} rounds with {s.teamSize} per team.</p>}
        </div>
      )}
      {mode !== "none" && <button className="btn primary" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button>}
      {saved && !error && <p role="status">Saved.</p>}
      <Problem>{error}</Problem>
    </form>
  );
}
