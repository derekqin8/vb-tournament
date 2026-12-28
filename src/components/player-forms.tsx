"use client";

import { useState } from "react";
import { playerAct } from "../app/p/[token]/actions";
import type { Score } from "../engine";
import { Problem, useAction } from "./command";

export function CheckIn({ token, away }: { token: string; away: boolean }) {
  const { pending, error, run } = useAction();
  return (
    <section className="notice check-in">
      <h2>{away ? "Are you back?" : "Are you at the venue?"}</h2>
      <p>{away ? "You're marked as away. Check in again to be put back in matches." : "Check in so you can be put in matches. Only tap this once you're really here."}</p>
      <button className="btn primary big" disabled={pending} onClick={() => run(() => playerAct(token, { type: "checkIn" }))}>{pending ? "Checking in…" : "I'm here"}</button>
      <Problem>{error}</Problem>
    </section>
  );
}

type Target = { token: string; roundId: string; court: number; target: number };

export function PlayerScore({ token, roundId, court, target, score, onDone }: Target & { score?: Score; onDone?: () => void }) {
  const [mine, setMine] = useState(score ? String(score.a) : "");
  const [theirs, setTheirs] = useState(score ? String(score.b) : "");
  const [late, setLate] = useState(!!score?.timeExpired);
  const [checking, setChecking] = useState(false);
  const { pending, error, run } = useAction();
  const [x, y] = [Number(mine), Number(theirs)];
  // Offer "time ran out" only where it could apply.
  const short = mine !== "" && theirs !== "" && x !== y && (Math.max(x, y) < target || Math.abs(x - y) === 1);
  const send = () => run(() => playerAct(token, {
    type: "score", roundId, court, mine: x, theirs: y, timeExpired: short && late,
    ...(score ? { replaces: { mine: score.a, theirs: score.b } } : {}),
  }), onDone);
  if (checking) return (
    <div className="score">
      <p className="confirm">{x === y ? "Tied" : x > y ? "You won" : "You lost"} {x}-{y}{short && late && ", time ran out"}. Is that right?</p>
      <div className="row">
        <button className="btn primary big" disabled={pending} onClick={send}>{pending ? "Saving…" : "Yes, save it"}</button>
        <button className="btn big" disabled={pending} onClick={() => setChecking(false)}>Change</button>
      </div>
      <Problem>{error}</Problem>
    </div>
  );
  return (
    <form className="score" onSubmit={(e) => { e.preventDefault(); setChecking(true); }}>
      <div className="score-pair">
        <label>Your team<input inputMode="numeric" pattern="[0-9]*" maxLength={2} required value={mine} onChange={(e) => setMine(e.target.value)} /></label>
        <label>Other team<input inputMode="numeric" pattern="[0-9]*" maxLength={2} required value={theirs} onChange={(e) => setTheirs(e.target.value)} /></label>
      </div>
      {short && <label className="check"><input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} /> Time ran out</label>}
      <button className="btn primary big">Enter score</button>
    </form>
  );
}

export function FixScore(props: Target & { score: Score }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn quiet flush" onClick={() => setOpen(true)}>Fix this score</button>;
  return (
    <>
      <PlayerScore {...props} onDone={() => setOpen(false)} />
      <button className="btn quiet flush" onClick={() => setOpen(false)}>Cancel</button>
    </>
  );
}
