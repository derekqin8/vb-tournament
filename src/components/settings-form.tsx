"use client";

import { useState } from "react";
import { byesPerRound, courtsUsed, minLadderMatches, planDay, tooManyByes } from "../engine";
import type { Settings } from "../tournament/state";
import { Problem, useCommand } from "./command";

type Path = Exclude<keyof Settings, "rounds"> | keyof Settings["rounds"];

export function SettingsForm({ id, settings, players: roster, mode }: { id: string; settings: Settings; players: number; mode: "all" | "some" | "none" }) {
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
    <label className="field small">{label}
      <input type="number" inputMode="numeric" min={0} required disabled={mode === "none" || (locked && mode !== "all")}
        value={Number.isNaN(get(k)) ? "" : get(k)} onChange={(e) => set(k, e.target.valueAsNumber)} />
    </label>
  );

  const total = s.rounds.session1 + s.rounds.session2 + s.rounds.ladder;
  const minutes = total * (s.timeCapMinutes + s.changeoverMinutes) + s.breakMinutes;
  const courts = courtsUsed(planned, s.nets, s.teamSize);
  const off = byesPerRound(planned, s.nets, s.teamSize);
  const spots = (s.rounds.session1 + s.rounds.session2) * courts * 2 * s.teamSize;
  const plan = planDay({ totalMinutes: hours * 60, breakMinutes: s.breakMinutes, timeCapMinutes: s.timeCapMinutes, changeoverMinutes: s.changeoverMinutes, teamSize: s.teamSize });
  const min = minLadderMatches(s.teamSize);

  return (
    <form onSubmit={(e) => { e.preventDefault(); send({ type: "updateSettings", settings: s }, () => setSaved(true)); }}>
      <fieldset><legend>Courts and teams</legend><div className="grid">
        {field("nets", "Nets")}{field("teamSize", "Players per team", true)}
        <label className="field small">Players expected
          <input type="number" min={1} value={Number.isNaN(planned) ? "" : planned} disabled={roster > 0} onChange={(e) => setPlanned(e.target.valueAsNumber)} />
        </label>
      </div></fieldset>
      <fieldset><legend>Matches</legend><div className="grid">
        {field("target", "Play to", true)}{field("cap", "Point cap", true)}{field("timeCapMinutes", "Time limit (min)")}
        {field("changeoverMinutes", "Changeover (min)")}{field("breakMinutes", "Breaks in total (min)")}
      </div></fieldset>
      <fieldset><legend>Rounds</legend><div className="grid">
        {field("session1", "Session 1")}{field("session2", "Session 2")}{field("ladder", "Ladder")}
      </div>
      {mode === "all" && (
        <div className="row suggest">
          <label className="field small">Hours available<input type="number" min={1} max={14} step={0.5} value={Number.isNaN(hours) ? "" : hours} onChange={(e) => setHours(e.target.valueAsNumber)} /></label>
          {plan.fits
            ? <button type="button" className="btn" onClick={() => { setSaved(false); setS({ ...s, rounds: { session1: plan.session1, session2: plan.session2, ladder: plan.ladder } }); }}>
                Use {plan.session1} / {plan.session2} / {plan.ladder}</button>
            : <p className="muted">Not enough time for a full event. Try a shorter time limit.</p>}
        </div>
      )}</fieldset>
      {minutes > 0 && (
        <div className={courts && !tooManyByes(planned, s.nets, s.teamSize) ? "preview" : "preview warn"} aria-live="polite">
          <p><strong>{Math.floor(minutes / 60)}h {minutes % 60}m</strong> for {total} rounds</p>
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
