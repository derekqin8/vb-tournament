import { PoolStandings, StandingsTable } from "../../../../components/standings";
import { computeRecords, rankForPools } from "../../../../engine";
import { requireTournament } from "../../../../server/auth";
import { currentRatings, playerIds, started } from "../../../../tournament/commands";

export default async function Standings({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { state: s } = await requireTournament(id);
  const ids = playerIds(s);
  const ratings = currentRatings(s);
  const names = new Map(s.players.map((p) => [p.id, p.name]));
  const records = computeRecords(ids, started(s));
  const played = ids.filter((p) => records.get(p)!.wins + records.get(p)!.losses > 0);
  const ranked = rankForPools(played, started(s), ratings, s.seed);
  const ladder = s.stage === "ladder" || s.stage === "complete";
  return (
    <>
      <h1>Standings</h1>
      {s.stage !== "complete" && <p className="muted">Players can't see this until the tournament is finished.</p>}
      {ladder && <PoolStandings s={s} />}
      <section>
        <h2>{ladder ? "All day by Elo" : "By Elo"}</h2>
        {ranked.length ? <StandingsTable rows={ranked.map((p, i) => ({ place: i + 1, name: names.get(p)!, record: records.get(p)!, rating: ratings.get(p)! }))} />
          : <p className="muted">Standings appear after the first score.</p>}
      </section>
    </>
  );
}
