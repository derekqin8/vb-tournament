"use client";

import { useState } from "react";
import { invite, uninvite } from "../app/admin/actions";
import { Problem, useAction } from "./command";

export function Helpers({ id, people }: { id: string; people: { email: string; role: string }[] }) {
  const [email, setEmail] = useState("");
  const { pending, error, run } = useAction();
  return (
    <>
      <ul className="list">
        {people.map((p) => (
          <li key={p.email} className="row between">
            <span>{p.email}</span>
            {p.role === "owner" ? <span className="muted">Owner</span>
              : <button className="btn quiet danger" disabled={pending} onClick={() => run(() => uninvite(id, p.email))}>Remove</button>}
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={(e) => { e.preventDefault(); run(() => invite(id, email), () => setEmail("")); }}>
        <input type="email" aria-label="Helper's email" placeholder="name@example.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn primary" disabled={pending}>Add helper</button>
      </form>
      <Problem>{error}</Problem>
    </>
  );
}
