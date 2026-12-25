import { Court } from "../../../../components/court";
import { EditScore } from "../../../../components/live-forms";
import { LocalTime } from "../../../../components/timer";
import { requireTournament } from "../../../../server/auth";
import { getQuery } from "../../../../server/db";
import { listActivity } from "../../../../server/store";
import { started } from "../../../../tournament/commands";
import { roundName } from "../../../../tournament/describe";

export default async function Matches({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { state: s } = await requireTournament(id);
  const activity = await listActivity(await getQuery(), id);
  const names = new Map(s.players.map((p) => [p.id, p.name]));
  const name = (x: string) => names.get(x) ?? "Unknown";
  const rounds = started(s).reverse();
  return (
    <>
      <h1>Matches</h1>
      {!rounds.length && <p className="muted">Results appear here once the first round starts.</p>}
      {rounds.map((r) => (
        <section key={r.id}>
          <h2>{roundName(r)}</h2>
          <div className="courts">
            {r.matches.map((m) => (
              <Court key={m.court} court={m.court} score={m.score} voided={m.voided}
                a={m.teamA.map((p) => ({ name: name(p) }))} b={m.teamB.map((p) => ({ name: name(p) }))}>
                <EditScore id={id} roundId={r.id} court={m.court} target={s.settings.target} score={m.score} voided={!!m.voided}
                  teamA={m.teamA.map(name).join(", ")} teamB={m.teamB.map(name).join(", ")} />
              </Court>
            ))}
          </div>
        </section>
      ))}
      <section>
        <h2>Change history</h2>
        {!activity.length && <p className="muted">Nothing yet.</p>}
        <ul className="history">
          {activity.map((x, i) => <li key={activity.length - i}><span>{x.summary}</span><span className="muted"><LocalTime at={x.at} /> by {x.actor}</span></li>)}
        </ul>
      </section>
    </>
  );
}
