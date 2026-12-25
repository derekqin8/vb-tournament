"use client";

import { useState, type FormEvent } from "react";
import type { Score } from "../engine";
import { Problem, useCommand } from "./command";

type Option = { value: string; label: string };

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Option[] }) {
  return (
    <label className="field">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">Choose a player</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

const submit = (work: () => void) => (e: FormEvent) => {
  e.preventDefault();
  work();
};

export function ScoreForm({ id, roundId, court, target, teamA, teamB, score, onDone }: {
  id: string; roundId: string; court: number; target: number; teamA: string; teamB: string; score?: Score; onDone?: () => void;
}) {
  const [a, setA] = useState(score ? String(score.a) : "");
  const [b, setB] = useState(score ? String(score.b) : "");
  const [late, setLate] = useState(!!score?.timeExpired);
  const { pending, error, send } = useCommand(id);
  const [x, y] = [Number(a), Number(b)];
  // Offer "time ran out" only where it could apply.
  const short = a !== "" && b !== "" && x !== y && (Math.max(x, y) < target || Math.abs(x - y) === 1);
  return (
    <form className="score" onSubmit={submit(() =>
      send({ type: "score", roundId, court, a: x, b: y, timeExpired: short && late }, onDone))}>
      <div className="score-row">
        <input aria-label={`Score for ${teamA}`} inputMode="numeric" pattern="[0-9]*" maxLength={2} required value={a} onChange={(e) => setA(e.target.value)} />
        <button className="btn primary" disabled={pending}>{pending ? "Saving…" : "Save score"}</button>
        <input aria-label={`Score for ${teamB}`} inputMode="numeric" pattern="[0-9]*" maxLength={2} required value={b} onChange={(e) => setB(e.target.value)} />
      </div>
      {short && <label className="check"><input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} /> Time ran out</label>}
      <Problem>{error}</Problem>
    </form>
  );
}

export function EditScore(props: {
  id: string; roundId: string; court: number; target: number; teamA: string; teamB: string; score?: Score; voided: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { pending, error, send } = useCommand(props.id);
  if (!open) return <button className="btn quiet" onClick={() => setOpen(true)}>{props.score ? "Correct" : "Enter score"}</button>;
  return (
    <div>
      <ScoreForm {...props} onDone={() => setOpen(false)} />
      <div className="row">
        {!props.voided && (
          <button className="btn quiet danger" disabled={pending}
            onClick={() => send({ type: "voidMatch", roundId: props.roundId, court: props.court }, () => setOpen(false))}>Void match</button>
        )}
        <button className="btn quiet" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <Problem>{error}</Problem>
    </div>
  );
}

export function StandIn({ id, roundId, players, subs, open }: { id: string; roundId: string; players: Option[]; subs: Option[]; open?: boolean }) {
  const [missing, setMissing] = useState("");
  const [substitute, setSubstitute] = useState("");
  const { pending, error, send } = useCommand(id);
  return (
    <details open={open}>
      <summary>Someone's missing</summary>
      {subs.length ? (
        <form onSubmit={submit(() => send({ type: "substitute", roundId, missing, substitute }, () => { setMissing(""); setSubstitute(""); }))}>
          <Pick label="Who is missing?" value={missing} onChange={setMissing} options={players} />
          <Pick label="Who steps in?" value={substitute} onChange={setSubstitute} options={subs} />
          <button className="btn" disabled={pending}>Replace player</button>
        </form>
      ) : <p>Nobody is free to step in right now.</p>}
      <Problem>{error}</Problem>
    </details>
  );
}

function SwapForm({ title, players, onSwap, pending, error }: {
  title: string; players: Option[]; onSwap: (a: string, b: string, done: () => void) => void; pending: boolean; error?: string;
}) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  return (
    <details>
      <summary>{title}</summary>
      <form onSubmit={submit(() => onSwap(a, b, () => { setA(""); setB(""); }))}>
        <Pick label="Swap" value={a} onChange={setA} options={players} />
        <Pick label="With" value={b} onChange={setB} options={players.filter((p) => p.value !== a)} />
        <button className="btn" disabled={pending}>Swap players</button>
      </form>
      <Problem>{error}</Problem>
    </details>
  );
}

export function SwapPlayers({ id, roundId, rev, players }: { id: string; roundId: string; rev: number; players: Option[] }) {
  const { pending, error, send } = useCommand(id);
  return <SwapForm title="Swap two players" players={players} pending={pending} error={error}
    onSwap={(a, b, done) => send({ type: "swapPlayers", roundId, rev, a, b }, done)} />;
}

export function SwapPools({ id, players }: { id: string; players: Option[] }) {
  const { pending, error, send } = useCommand(id);
  return <SwapForm title="Move players between pools" players={players} pending={pending} error={error}
    onSwap={(a, b, done) => send({ type: "swapPools", a, b }, done)} />;
}

export function AddToPool({ id, players, pools }: { id: string; players: Option[]; pools: number[] }) {
  const [playerId, setPlayer] = useState("");
  const [pool, setPool] = useState(pools.at(-1) ?? 1);
  const { pending, error, send } = useCommand(id);
  return (
    <form className="notice" onSubmit={submit(() => send({ type: "addToPool", playerId, pool }, () => setPlayer("")))}>
      <h3>Late arrivals</h3>
      <Pick label="Player" value={playerId} onChange={setPlayer} options={players} />
      <label className="field">Pool
        <select value={pool} onChange={(e) => setPool(Number(e.target.value))}>{pools.map((p) => <option key={p}>{p}</option>)}</select>
      </label>
      <button className="btn" disabled={pending}>Add to pool</button>
      <Problem>{error}</Problem>
    </form>
  );
}
