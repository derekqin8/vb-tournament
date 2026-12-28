import type { ReactNode } from "react";
import type { Score } from "../engine";

type Side = { name: string; missing?: boolean }[];

function Team({ side, won }: { side: Side; won: boolean }) {
  return (
    <ul className={won ? "team won" : "team"}>
      {side.map((p) => <li key={p.name} className={p.missing ? "missing" : undefined}>{p.name}{p.missing && <small>not here</small>}</li>)}
    </ul>
  );
}

/** A court seen from above: one team each side of the net. */
export function Court({ court, a, b, score, voided, label, children }: {
  court: number; a: Side; b: Side; score?: Score; voided?: boolean; label?: string; children?: ReactNode;
}) {
  const live = score && !voided;
  return (
    <article className="court-card">
      <header>
        <h3>Court {court}</h3>
        {voided && <span className="tag">Void</span>}
        {live && <span className="final">{score.a}-{score.b}{score.timeExpired && <small> on time</small>}</span>}
      </header>
      <div className="court">
        <Team side={a} won={!!live && score.a > score.b} />
        <Team side={b} won={!!live && score.b > score.a} />
      </div>
      {label && <p className="muted court-label">{label}</p>}
      {children}
    </article>
  );
}
