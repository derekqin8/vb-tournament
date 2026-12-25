"use client";

import { useActionState, useState } from "react";
import { create } from "../app/admin/actions";
import { Problem } from "./command";

export function CreateForm({ past }: { past: { id: string; name: string }[] }) {
  const [result, action, pending] = useActionState(create, {});
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  return (
    <form action={action} className="panel">
      <h2>New tournament</h2>
      <label className="field">Name<input name="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field">Date<input name="date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
      {past.length > 0 && (
        <label className="field">Settings
          <select name="copyFrom"><option value="">Standard (36 players, 3v3)</option>{past.map((t) => <option key={t.id} value={t.id}>Same as {t.name}</option>)}</select>
        </label>
      )}
      <button className="btn primary" disabled={pending}>{pending ? "Creating…" : "Create tournament"}</button>
      <Problem>{result.error}</Problem>
    </form>
  );
}
