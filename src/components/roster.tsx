"use client";

import { useState } from "react";
import type { PlayerStatus } from "../engine";
import { STATUS_NAMES } from "../tournament/describe";
import { Cmd, Problem, useCommand } from "./command";

type Row = { id: string; name: string; status: PlayerStatus; link?: string };

export const PrintButton = () => <button className="btn primary" onClick={() => window.print()}>Print</button>;

function PersonalLink({ id, playerId, link }: { id: string; playerId: string; link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row">
      <button className="btn" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => window.prompt("Copy this link", link))}>{copied ? "Copied" : "Copy link"}</button>
      <a className="btn quiet" href={link} target="_blank" rel="noreferrer">Open their page</a>
      <Cmd id={id} command={{ type: "replaceLink", playerId }} confirm="Their current link and QR code will stop working.">Replace link</Cmd>
    </div>
  );
}

function PlayerRow({ id, p, canCheckIn, canRemove }: { id: string; p: Row; canCheckIn: boolean; canRemove: boolean }) {
  const { pending, error, send } = useCommand(id);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(p.name);
  const set = (status: PlayerStatus) => send({ type: "setStatus", playerId: p.id, status }, () => setOpen(false));
  return (
    <li>
      <div className="row between">
        <button className="player" aria-expanded={open} onClick={() => setOpen(!open)}>
          <strong>{p.name}</strong><span className={`status ${p.status}`}>{STATUS_NAMES[p.status]}</span>
        </button>
        {canCheckIn && p.status !== "checked_in" && <button className="btn primary" disabled={pending} onClick={() => set("checked_in")}>Check in</button>}
      </div>
      {open && (
        <div className="row more">
          {canCheckIn && p.status === "checked_in" && <button className="btn" disabled={pending} onClick={() => set("away")}>Stepped out</button>}
          {canCheckIn && p.status === "checked_in" && <button className="btn" disabled={pending} onClick={() => set("expected")}>Undo check-in</button>}
          {canCheckIn && p.status !== "withdrawn" && <button className="btn" disabled={pending} onClick={() => set("withdrawn")}>Left for the day</button>}
          <form className="row" onSubmit={(e) => { e.preventDefault(); send({ type: "renamePlayer", playerId: p.id, name }, () => setOpen(false)); }}>
            <input aria-label="Name" value={name} maxLength={40} required onChange={(e) => setName(e.target.value)} />
            <button className="btn" disabled={pending || name === p.name}>Rename</button>
          </form>
          {p.link && <PersonalLink key={p.link} id={id} playerId={p.id} link={p.link} />}
          {canRemove && <button className="btn danger" disabled={pending} onClick={() => send({ type: "removePlayer", playerId: p.id })}>Remove</button>}
        </div>
      )}
      <Problem>{error}</Problem>
    </li>
  );
}

export function RosterList({ id, players, canCheckIn, canRemove }: { id: string; players: Row[]; canCheckIn: boolean; canRemove: boolean }) {
  const [find, setFind] = useState("");
  const [waiting, setWaiting] = useState(false);
  if (!players.length) return <p className="muted">No players yet.</p>;
  const here = players.filter((p) => p.status === "checked_in").length;
  const shown = players.filter((p) =>
    p.name.toLowerCase().includes(find.toLowerCase()) && (!waiting || p.status === "expected" || p.status === "away"));
  return (
    <>
      <p className="count"><strong>{here}</strong> of {players.length} checked in</p>
      <div className="row">
        <input type="search" aria-label="Find a player" placeholder="Find a player" value={find} onChange={(e) => setFind(e.target.value)} />
        <label className="check"><input type="checkbox" checked={waiting} onChange={(e) => setWaiting(e.target.checked)} /> Only those not here</label>
      </div>
      <ul className="list">{shown.map((p) => <PlayerRow key={p.id} id={id} p={p} canCheckIn={canCheckIn} canRemove={canRemove} />)}</ul>
      {!shown.length && <p className="muted">Nobody matches.</p>}
    </>
  );
}

export function AddPlayers({ id }: { id: string }) {
  const [text, setText] = useState("");
  const { pending, error, send } = useCommand(id);
  const names = text.split(/[\n,]/).map((n) => n.trim()).filter(Boolean);
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); if (names.length) send({ type: "addPlayers", names }, () => setText("")); }}>
      <h2>Add players</h2>
      <label className="field">Names, one per line
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Alex P\nSam K"} />
      </label>
      <p className="muted">First name and last initial is enough. Everyone in the tournament sees these names.</p>
      <button className="btn primary" disabled={pending || !names.length}>{names.length > 1 ? `Add ${names.length} players` : "Add player"}</button>
      <Problem>{error}</Problem>
    </form>
  );
}
