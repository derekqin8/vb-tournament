import Link from "next/link";
import { renderSVG } from "uqr";
import { Cmd } from "../../../../components/command";
import { PrintButton } from "../../../../components/roster";
import { requireTournament } from "../../../../server/auth";
import { siteUrl } from "../../../../server/links";

export default async function QrSheet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { state: s, name } = await requireTournament(id);
  const site = await siteUrl();
  const players = s.players.filter((p) => p.status !== "withdrawn").sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section>
      <div className="no-print">
        <h1>QR codes</h1>
        <p>Print this and cut it up, or leave it at the check-in table. Each code opens that player's own page, so nobody should scan someone else's.</p>
        <div className="row actions">
          {players.some((p) => !p.token) ? <Cmd id={id} command={{ type: "createLinks" }} primary>Create player links</Cmd> : players.length > 0 && <PrintButton />}
          <Link className="btn" href={`/admin/${id}/roster`}>Back to roster</Link>
        </div>
      </div>
      <ul className="qr-sheet">
        {players.filter((p) => p.token).map((p) => (
          <li key={p.id}>
            <div aria-hidden="true" dangerouslySetInnerHTML={{ __html: renderSVG(`${site}/p/${p.token}`, { ecc: "M", border: 3 }) }} />
            <strong>{p.name}</strong><span>{name}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
