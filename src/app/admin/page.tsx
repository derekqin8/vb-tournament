import Link from "next/link";
import { CreateForm } from "../../components/create-form";
import { canCreate, requireEmail } from "../../server/auth";
import { getQuery } from "../../server/db";
import { listTournaments } from "../../server/store";
import { STAGE_NAMES } from "../../tournament/describe";
import type { EventStage } from "../../tournament/state";
import { signOut } from "./actions";

export default async function Tournaments() {
  const email = await requireEmail();
  const list = await listTournaments(await getQuery(), email);
  const creator = canCreate(email);
  return (
    <main className="page narrow">
      <div className="row between">
        <h1>Tournaments</h1>
        <form action={signOut}><button className="btn quiet">Sign out</button></form>
      </div>
      {list.length ? (
        <ul className="list">
          {list.map((t) => (
            <li key={t.id}>
              <Link href={`/admin/${t.id}`} className="list-link">
                <strong>{t.name}</strong>
                <span className="muted">{t.date}, {STAGE_NAMES[t.stage as EventStage].toLowerCase()}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">
          {creator ? "No tournaments yet. Create your first one below."
            : `No tournaments for ${email}. Ask the organizer to invite this address.`}
        </p>
      )}
      {creator && <CreateForm past={list.map(({ id, name }) => ({ id, name }))} />}
    </main>
  );
}
