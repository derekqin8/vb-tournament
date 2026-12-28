import Link from "next/link";
import { Cmd } from "../../../components/command";
import { Court } from "../../../components/court";
import { AddToPool, ScoreForm, StandIn, SwapPlayers, SwapPools } from "../../../components/live-forms";
import { Expected, Timer } from "../../../components/timer";
import { courtsUsed, tooManyByes } from "../../../engine";
import { requireTournament } from "../../../server/auth";
import { currentRatings, nextDraft, onCourt, poolsOutOfDate, poolStandings, proposeSubs, subCandidates } from "../../../tournament/commands";
import { roundName } from "../../../tournament/describe";
import type { LiveRound, TournamentState } from "../../../tournament/state";
import { afterRound, expectedTime } from "../../../tournament/times";

type P = { id: string; s: TournamentState };
const namer = (s: TournamentState) => {
  const names = new Map(s.players.map((p) => [p.id, p.name]));
  return (pid: string) => names.get(pid) ?? "Unknown";
};
const options = (s: TournamentState, ids: string[]) => {
  const name = namer(s);
  return ids.map((value) => ({ value, label: name(value) }));
};

export default async function Live({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { state: s } = await requireTournament(id);
  return <><Disputes id={id} s={s} /><Stage id={id} s={s} /></>;
}

/** Two players in the same match entered different scores. */
function Disputes({ id, s }: P) {
  const name = namer(s);
  return s.disputes?.map((d) => {
    const r = s.rounds.find((x) => x.id === d.roundId);
    const m = r?.matches.find((x) => x.court === d.court);
    if (!r || !m?.score) return null;
    const line = (x: { a: number; b: number }) => `${m.teamA.map(name).join(", ")} ${x.a}, ${m.teamB.map(name).join(", ")} ${x.b}`;
    return (
      <div className="notice" key={`${d.roundId}-${d.court}`}>
        <h3>Two scores for {roundName(r)}, court {d.court}</h3>
        <p>Saved: {line(m.score)}<br />{name(d.playerId)} entered: {line(d)}</p>
        <div className="row">
          <Cmd id={id} command={{ type: "dismissDispute", roundId: d.roundId, court: d.court }}>Keep {`${m.score.a}-${m.score.b}`}</Cmd>
          <Cmd id={id} command={{ type: "score", roundId: d.roundId, court: d.court, a: d.a, b: d.b, timeExpired: !!d.timeExpired }}>Change to {`${d.a}-${d.b}`}</Cmd>
        </div>
      </div>
    );
  });
}

function Stage({ id, s }: P) {
  const here = s.players.filter((p) => p.status === "checked_in").length;
  const counts = (
    <p className="count"><strong>{here}</strong> of {s.players.length} checked in{" "}
      <Link href={`/admin/${id}/roster`}>Open roster</Link></p>
  );

  if (s.stage === "setup") return (
    <section>
      <h1>Get ready</h1>
      <p>{s.players.length ? `${s.players.length} players on the roster.` : "Add your players, then open check-in."}</p>
      <div className="row">
        <Link className="btn" href={`/admin/${id}/setup`}>Settings</Link>
        <Link className="btn" href={`/admin/${id}/roster`}>Roster</Link>
        {s.players.length > 0 && <Cmd id={id} command={{ type: "openCheckIn" }} primary>Open check-in</Cmd>}
      </div>
    </section>
  );

  if (s.stage === "checkin") {
    const { nets, teamSize } = s.settings;
    const courts = courtsUsed(here, nets, teamSize);
    return (
      <section>
        <h1>Check-in is open</h1>
        <Expected time={expectedTime(s, { stage: "session1", number: 1 }, Date.now())} />
        {counts}
        {courts > 0
          ? <p>With who's here now: {courts} {courts === 1 ? "court" : "courts"}, {here - courts * 2 * teamSize} sitting out each round.
              {tooManyByes(here, nets, teamSize) && " That's more than a third of players."}</p>
          : <p>You need at least {2 * teamSize} players checked in to draw session 1.</p>}
        <Cmd id={id} command={{ type: "startSession1" }} primary disabled={!courts}>Draw session 1</Cmd>
      </section>
    );
  }

  if (s.stage === "pool_review") return <PoolReview id={id} s={s} counts={counts} />;
  if (s.stage === "ladder" || s.stage === "complete") return <Ladder id={id} s={s} />;

  const active = s.rounds.find((r) => r.status === "active");
  const next = nextDraft(s);
  return (
    <>
      {active && <ActiveRound id={id} s={s} r={active} />}
      {next ? <NextRound id={id} s={s} r={next} waiting={!!active} counts={counts} />
        : !active && (
          <section>
            <h2>Not enough players for a round</h2>
            {counts}
            <p>The next round appears once {2 * s.settings.teamSize} players are available.</p>
          </section>
        )}
      {active && !next && (
        <>
          {s.stage === "session2" && active.number < s.settings.rounds.session2 && <p className="muted">The next round is drawn when these scores are in.</p>}
          <Expected time={expectedTime(s, afterRound(s, active), Date.now())} />
        </>
      )}
    </>
  );
}

function Match({ id, s, r, scoring }: P & { r: LiveRound; scoring: boolean }) {
  const name = namer(s);
  const expected = new Set(s.players.filter((p) => p.status !== "checked_in").map((p) => p.id));
  return r.matches.map((m) => {
    const open = r.status === "active" && !m.score && !m.voided;
    return (
      <Court key={m.court} court={m.court} score={m.score} voided={m.voided}
        a={m.teamA.map((p) => ({ name: name(p), missing: r.status === "draft" && expected.has(p) }))}
        b={m.teamB.map((p) => ({ name: name(p), missing: r.status === "draft" && expected.has(p) }))}>
        {scoring && open && (
          <>
            <ScoreForm id={id} roundId={r.id} court={m.court} target={s.settings.target}
              teamA={m.teamA.map(name).join(", ")} teamB={m.teamB.map(name).join(", ")} />
            <StandIn id={id} roundId={r.id} players={options(s, [...m.teamA, ...m.teamB])} subs={options(s, subCandidates(s, r))} />
          </>
        )}
      </Court>
    );
  });
}

function ActiveRound({ id, s, r }: P & { r: LiveRound }) {
  const left = r.matches.filter((m) => !m.score && !m.voided).length;
  const name = namer(s);
  return (
    <section>
      <div className="row between">
        <h1>{roundName(r)} <span className="of">of {s.settings.rounds[r.stage]}</span></h1>
        <Timer startedAt={r.startedAt!} minutes={s.settings.timeCapMinutes} />
      </div>
      <p className="muted">{left} {left === 1 ? "score" : "scores"} to go</p>
      <div className="courts"><Match id={id} s={s} r={r} scoring /></div>
      <SittingOut names={r.byes.map((b) => name(b.playerId))} />
      {left === r.matches.length && <Cmd id={id} command={{ type: "undoStart", roundId: r.id }} confirm="Undo the start?">Undo start</Cmd>}
    </section>
  );
}

function NextRound({ id, s, r, waiting, counts }: P & { r: LiveRound; waiting: boolean; counts: React.ReactNode }) {
  const name = namer(s);
  const plan = proposeSubs(s, r);
  const subs = plan.forfeits.map(({ missing, substitute }) => ({ missing, substitute }));
  return (
    <section className={waiting ? "later" : undefined}>
      <h2>{waiting ? "Up next: " : ""}{roundName(r)} <span className="of">of {s.settings.rounds[r.stage]}</span></h2>
      <Expected time={expectedTime(s, r, Date.now())} />
      {!waiting && counts}
      <div className="courts"><Match id={id} s={s} r={r} scoring={false} /></div>
      <SittingOut names={r.byes.map((b) => name(b.playerId))} />
      {!waiting && plan.missing.length > 0 && (
        <div className="notice">
          <h3>{plan.missing.length === 1 ? "1 player isn't here" : `${plan.missing.length} players aren't here`}</h3>
          <ul>
            {plan.forfeits.map((f) => <li key={f.missing}><strong>{name(f.substitute)}</strong> would play for {name(f.missing)}</li>)}
            {plan.unfilled.map((p) => <li key={p}>Nobody is free to play for <strong>{name(p)}</strong></li>)}
          </ul>
          {plan.unfilled.length > 0 && <p>Wait for them to check in, or redraw with who's here.</p>}
        </div>
      )}
      {!waiting && (
        <div className="row actions">
          {plan.unfilled.length === 0 && (
            <Cmd id={id} command={{ type: "startRound", roundId: r.id, rev: r.rev, subs }} primary>
              {subs.length ? "Substitute and start" : "Start round"}
            </Cmd>
          )}
          {plan.missing.length > 0 && <Cmd id={id} command={{ type: "redraw", checkedInOnly: true }}>Redraw with who's here</Cmd>}
          <Cmd id={id} command={{ type: "redraw", checkedInOnly: false }} confirm="Replace this draw?">Redraw</Cmd>
        </div>
      )}
      <SwapPlayers id={id} roundId={r.id} rev={r.rev} players={options(s, [...onCourt(r), ...r.byes.map((b) => b.playerId)])} />
    </section>
  );
}

function SittingOut({ names }: { names: string[] }) {
  if (!names.length) return null;
  return <p className="sitting"><strong>Sitting out:</strong> {names.join(", ")}</p>;
}

function PoolReview({ id, s, counts }: P & { counts: React.ReactNode }) {
  const name = namer(s);
  const ratings = currentRatings(s);
  return (
    <section>
      <h1>Check the pools</h1>
      <Expected time={expectedTime(s, { stage: "ladder", number: 1 }, Date.now())} />
      <p>Everyone starts the ladder at 0-0. The best record in pool 1 wins the tournament.</p>
      {counts}
      {poolsOutOfDate(s) && (
        <div className="notice">
          <p>A corrected score has changed the ratings since these pools were formed.</p>
          <Cmd id={id} command={{ type: "rebuildPools" }}>Rebuild pools</Cmd>
        </div>
      )}
      <div className="courts">
        {s.pools.map((p) => (
          <div className="pool" key={p.rank}>
            <h3>Pool {p.rank} <span className="of">court {p.court}</span></h3>
            <ol>{p.players.map((x) => <li key={x}><span>{name(x)}</span><span className="num">{Math.round(ratings.get(x)!)}</span></li>)}</ol>
          </div>
        ))}
      </div>
      {s.pools.length ? <Cmd id={id} command={{ type: "startLadder" }} primary confirm="Start the ladder? Pools can't change after this.">Start ladder</Cmd>
        : <p>Not enough players are checked in for a match.</p>}
      {s.pools.length > 1 && (
        <SwapPools id={id} players={s.pools.flatMap((p) => p.players.map((x) => ({ value: x, label: `${name(x)} (pool ${p.rank})` })))} />
      )}
    </section>
  );
}

function Ladder({ id, s }: P) {
  const name = namer(s);
  const over = s.stage === "complete";
  const unfinished = s.rounds.some((r) => r.status !== "done");
  const inPool = new Set(s.pools.flatMap((p) => p.players));
  const unplaced = s.players.filter((p) => p.status === "checked_in" && !inPool.has(p.id));
  const champions = s.pools[0] ? poolStandings(s, s.pools[0]).filter((x) => x.place === 1) : [];
  return (
    <>
      {over ? (
        <section className="champion">
          <p>{champions.length > 1 ? "Champions" : "Champion"}</p>
          <h1>{champions.map((x) => name(x.playerId)).join(" and ")}</h1>
          <Link href={`/admin/${id}/standings`}>Full standings</Link>
        </section>
      ) : (
        <div className="row between">
          <h1>Ladder</h1>
          <Cmd id={id} command={{ type: "setPaused", paused: !s.paused }}>{s.paused ? "Resume" : "Pause"}</Cmd>
        </div>
      )}
      {s.paused && !over && <p className="notice">Paused. Matches in play can finish, but new ones won't start.</p>}
      {!over && poolsOutOfDate(s) && <p className="notice">A corrected score would have changed the pools. They stay as they are now the ladder has started.</p>}
      {!over && unplaced.length > 0 && (
        <AddToPool id={id} players={options(s, unplaced.map((p) => p.id))} pools={s.pools.filter((p) => p.rank > 1 || s.pools.length === 1).map((p) => p.rank)} />
      )}
      {!over && s.pools.map((p) => {
        const active = s.rounds.find((r) => r.pool === p.rank && r.status === "active");
        const next = s.rounds.find((r) => r.pool === p.rank && r.status === "draft");
        const r = active ?? next;
        const total = s.rounds.filter((x) => x.pool === p.rank).length;
        const missing = next ? onCourt(next).filter((x) => s.players.find((y) => y.id === x)?.status !== "checked_in") : [];
        return (
          <section key={p.rank}>
            <div className="row between">
              <h2>Pool {p.rank} {r && <span className="of">match {r.number} of {total}</span>}</h2>
              {active && <Timer startedAt={active.startedAt!} minutes={s.settings.timeCapMinutes} />}
            </div>
            {!r && <p className="muted">All matches played. <strong>{poolStandings(s, p).filter((x) => x.place === 1).map((x) => name(x.playerId)).join(" and ")}</strong> won this pool.</p>}
            {r && <div className="courts one"><Match id={id} s={s} r={r} scoring /></div>}
            {r && <SittingOut names={r.byes.map((b) => name(b.playerId))} />}
            {!active && next && (
              <div className="notice">
                <p>{missing.length ? `Waiting for ${missing.map(name).join(", ")}.`
                  : s.paused ? "Ready when you resume." : "Waiting for a player who is on another court."}</p>
                {missing.length > 0 && <StandIn id={id} roundId={next.id} open players={options(s, missing)} subs={options(s, subCandidates(s, next))} />}
              </div>
            )}
            {next && <Cmd id={id} command={{ type: "endPool", pool: p.rank }} confirm="Drop this pool's remaining matches?">End pool early</Cmd>}
          </section>
        );
      })}
      {!over && !unfinished && <Cmd id={id} command={{ type: "finish" }} primary confirm="Finish and lock in the results?">Finish tournament</Cmd>}
    </>
  );
}
