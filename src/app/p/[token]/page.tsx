import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { AutoRefresh } from "../../../components/auto-refresh";
import { Court } from "../../../components/court";
import { CheckIn, FixScore, PlayerScore } from "../../../components/player-forms";
import { PoolStandings } from "../../../components/standings";
import { Expected, Timer, When } from "../../../components/timer";
import { getQuery } from "../../../server/db";
import { loadByToken } from "../../../server/store";
import { poolStandings, started } from "../../../tournament/commands";
import { roundName } from "../../../tournament/describe";
import { playerView, type MatchView, type PlayerView, type Row } from "../../../tournament/player";
import type { TournamentState } from "../../../tournament/state";

type Props = { params: Promise<{ token: string }> };
const load = cache(async (token: string) => {
  await connection();
  return (await loadByToken(await getQuery(), token)) ?? notFound();
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await load((await params).token)).name };
}

const ordinal = (n: number) => {
  const tens = n % 100;
  return `${n}${tens > 10 && tens < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export default async function PlayerPage({ params }: Props) {
  const { token } = await params;
  const t = await load(token);
  const now = Date.now();
  const v = playerView(t.state, t.playerId, now);
  const target = t.state.settings.target;
  return (
    <>
      <header className="top"><div className="top-in player-top">
        <span className="top-name">{v.name}</span>
        <span>{t.name}</span>
      </div></header>
      <AutoRefresh at={now} />
      <main className="page narrow">
        {v.canCheckIn && <CheckIn token={token} away={v.status === "away"} />}
        {v.now && <Now token={token} now={v.now} target={target} />}
        {v.stage === "complete" && <Champion s={t.state} me={t.playerId} />}
        <Record v={v} />
        {v.stage !== "complete" && (
          <section>
            <h2>My matches</h2>
            <ol className="timeline">{v.rows.map((r) => <MatchRow key={r.key} token={token} r={r} target={target} />)}</ol>
            {v.stage === "session1" && <p className="muted">Later matches can change if someone arrives late or leaves.</p>}
          </section>
        )}
        {v.stage === "complete" && <Results s={t.state} />}
      </main>
    </>
  );
}

const teams = (m: MatchView) => <Court court={m.court} a={m.mine} b={m.theirs} score={m.score} voided={m.voided} label="Your team is on the left" />;

function Now({ token, now, target }: { token: string; now: NonNullable<PlayerView["now"]>; target: number }) {
  return (
    <section className={now.live ? "now live" : "now"} aria-live="polite">
      <div className="row between">
        <h1>{now.title}</h1>
        {now.live && <Timer startedAt={now.live.startedAt} minutes={now.live.minutes} />}
      </div>
      {now.live && <p className="now-when">Playing now</p>}
      {!now.live && <Expected time={now.time} label={`${now.when ?? "Be there by"} about`} />}
      {now.note && <p>{now.note}</p>}
      {now.match && teams(now.match)}
      {now.live && now.match && <PlayerScore key={now.match.roundId} token={token} roundId={now.match.roundId} court={now.match.court} target={target} />}
    </section>
  );
}

function Record({ v }: { v: PlayerView }) {
  if (!v.record) return null;
  const { wins, losses, pointDiff, rank } = v.record;
  return (
    <section>
      <h2>My record</h2>
      <dl className="stats">
        {v.ladder && <div><dt>Pool {v.ladder.pool}</dt><dd>{v.ladder.wins + v.ladder.losses ? <>{ordinal(v.ladder.place)} <small>of {v.ladder.of}</small></> : "0-0"}</dd></div>}
        {v.ladder && v.ladder.wins + v.ladder.losses > 0 && <div><dt>Ladder</dt><dd>{v.ladder.wins}-{v.ladder.losses}</dd></div>}
        {rank && <div><dt>Rank</dt><dd>{ordinal(rank.place)} <small>of {rank.of}</small></dd></div>}
        <div><dt>{v.ladder ? "All day" : "Won-lost"}</dt><dd>{wins}-{losses}</dd></div>
        <div><dt>Points +/-</dt><dd>{signed(pointDiff)}</dd></div>
      </dl>
    </section>
  );
}

function MatchRow({ token, r, target }: { token: string; r: Row; target: number }) {
  const m = r.match;
  const names = (side: MatchView["mine"]) => side.map((p) => p.name).filter((n) => n !== "You").join(", ");
  const result = m?.voided ? "Cancelled" : m?.score ? `${m.score.a > m.score.b ? "Won" : "Lost"} ${m.score.a}-${m.score.b}` : undefined;
  return (
    <li className={r.state}>
      <div className="row between">
        <strong>{r.label}</strong>
        <span className="muted">{result ? <span className={m?.score && !m.voided && m.score.a > m.score.b ? "result won" : "result"}>{result}</span>
          : r.state === "live" ? "Playing now" : r.time && r.state !== "done" && <>about <When time={r.time} /></>}</span>
      </div>
      {m ? <p>Court {m.court} with {names(m.mine)}<br /><span className="muted">against {names(m.theirs)}</span></p> : <p className="muted">{r.note}</p>}
      {m?.disputed && <p className="notice">You entered {m.disputed.mine}-{m.disputed.theirs}, but a different score was saved first. The organizer has been told.</p>}
      {m?.editable && m.score && <FixScore token={token} roundId={m.roundId} court={m.court} target={target} score={m.score} />}
    </li>
  );
}

function Champion({ s, me }: { s: TournamentState; me: string }) {
  const winners = s.pools[0] ? poolStandings(s, s.pools[0]).filter((x) => x.place === 1).map((x) => x.playerId) : [];
  const names = winners.map((w) => s.players.find((p) => p.id === w)?.name).join(" and ");
  return (
    <section className="champion">
      <p>{winners.length > 1 ? "Champions" : "Champion"}</p>
      <h1>{names}</h1>
      {winners.includes(me) && <p>That's you. Congratulations!</p>}
    </section>
  );
}

/** Only shown once the tournament is finished. */
function Results({ s }: { s: TournamentState }) {
  const names = new Map(s.players.map((p) => [p.id, p.name]));
  const side = (ids: string[]) => ids.map((p) => ({ name: names.get(p) ?? "Unknown" }));
  return (
    <>
      <PoolStandings s={s} />
      <section>
        <h2>All results</h2>
        {started(s).map((r) => (
          <details key={r.id}>
            <summary>{roundName(r)}</summary>
            <div className="courts">{r.matches.map((m) => <Court key={m.court} court={m.court} a={side(m.teamA)} b={side(m.teamB)} score={m.score} voided={m.voided} />)}</div>
          </details>
        ))}
      </section>
    </>
  );
}
