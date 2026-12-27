import { SettingsForm } from "../../../../components/settings-form";
import { requireTournament } from "../../../../server/auth";
import { started } from "../../../../tournament/commands";

export default async function Setup({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { state: s } = await requireTournament(id);
  const early = s.stage === "setup" || s.stage === "checkin";
  const sessions = s.stage === "session1" || s.stage === "session2";
  return (
    <section>
      <h1>Settings</h1>
      {!early && <p className="muted">{sessions ? "Team size and scoring are fixed now that play has started." : "Settings are fixed now that the pools are formed."}</p>}
      <SettingsForm id={id} settings={s.settings} players={s.players.filter((p) => p.status !== "withdrawn").length} begun={started(s).length > 0} mode={early ? "all" : sessions ? "some" : "none"} />
    </section>
  );
}
