import { AddPlayers, RosterList } from "../../../../components/roster";
import { requireTournament } from "../../../../server/auth";

export default async function Roster({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { state: s } = await requireTournament(id);
  const early = s.stage === "setup" || s.stage === "checkin";
  return (
    <section>
      <h1>Roster</h1>
      <RosterList id={id} canCheckIn={s.stage !== "setup" && s.stage !== "complete"} canRemove={early}
        players={s.players.map(({ id: value, name, status }) => ({ id: value, name, status })).sort((a, b) => a.name.localeCompare(b.name))} />
      {s.stage !== "complete" && <AddPlayers id={id} />}
    </section>
  );
}
