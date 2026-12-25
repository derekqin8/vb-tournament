import { computeRecords, rankForPools, type PlayerRecord } from "../../../../engine";
import { requireTournament } from "../../../../server/auth";
import { currentRatings, playerIds, poolStandings, started } from "../../../../tournament/commands";

type Row = { place: number; name: string; record: PlayerRecord; rating: number };

function Table({ rows }: { rows: Row[] }) {
  return (
    <div className="scroll">
      <table>
        <thead><tr><th>#</th><th className="left">Player</th><th>W</th><th>L</th><th>+/-</th><th>Elo</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>{r.place}</td><td className="left">{r.name}</td><td>{r.record.wins}</td><td>{r.record.losses}</td>
              <td>{r.record.pointDiff > 0 ? "+" : ""}{r.record.pointDiff}</td><td>{Math.round(r.rating)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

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
      <p className="muted">Players can't see this until the tournament is finished.</p>
      {ladder && s.pools.map((p) => (
        <section key={p.rank}>
          <h2>Pool {p.rank} <span className="of">ladder record</span></h2>
          <Table rows={poolStandings(s, p).map((x) => ({ place: x.place, name: names.get(x.playerId)!, record: x.record, rating: ratings.get(x.playerId)! }))} />
        </section>
      ))}
      <section>
        <h2>{ladder ? "All day by Elo" : "By Elo"}</h2>
        {ranked.length ? <Table rows={ranked.map((p, i) => ({ place: i + 1, name: names.get(p)!, record: records.get(p)!, rating: ratings.get(p)! }))} />
          : <p className="muted">Standings appear after the first score.</p>}
      </section>
    </>
  );
}
