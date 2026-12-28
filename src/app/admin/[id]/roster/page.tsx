import Link from "next/link";
import { AddPlayers, RosterList } from "../../../../components/roster";
import { requireTournament } from "../../../../server/auth";
import { siteUrl } from "../../../../server/links";

export default async function Roster({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { state: s } = await requireTournament(id);
  const site = await siteUrl();
  const early = s.stage === "setup" || s.stage === "checkin";
  return (
    <section>
      <div className="row between"><h1>Roster</h1>{s.players.length > 0 && <Link className="btn" href={`/admin/${id}/qr`}>Player links and QR codes</Link>}</div>
      <RosterList id={id} canCheckIn={s.stage !== "setup" && s.stage !== "complete"} canRemove={early}
        players={s.players.map(({ id: value, name, status, token }) => ({ id: value, name, status, ...(token ? { link: `${site}/p/${token}` } : {}) })).sort((a, b) => a.name.localeCompare(b.name))} />
      {s.stage !== "complete" && <AddPlayers id={id} />}
    </section>
  );
}
