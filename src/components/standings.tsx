import type { PlayerRecord } from "../engine";
import { currentRatings, poolStandings } from "../tournament/commands";
import type { TournamentState } from "../tournament/state";

type Row = { place: number; name: string; record: PlayerRecord; rating: number };

export function StandingsTable({ rows }: { rows: Row[] }) {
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

export function PoolStandings({ s }: { s: TournamentState }) {
  const ratings = currentRatings(s);
  const names = new Map(s.players.map((p) => [p.id, p.name]));
  return s.pools.map((p) => (
    <section key={p.rank}>
      <h2>Pool {p.rank} <span className="of">ladder record</span></h2>
      <StandingsTable rows={poolStandings(s, p).map((x) => ({ place: x.place, name: names.get(x.playerId)!, record: x.record, rating: ratings.get(x.playerId)! }))} />
    </section>
  ));
}
