import Link from "next/link";
import type { ReactNode } from "react";
import { AutoRefresh } from "../../../components/auto-refresh";
import { Tabs } from "../../../components/tabs";
import { requireTournament } from "../../../server/auth";
import { STAGE_NAMES } from "../../../tournament/describe";

export default async function TournamentLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await requireTournament(id);
  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="row between">
            <Link href="/admin" className="top-name">{t.name}</Link>
            <span className="stage">{STAGE_NAMES[t.state.stage]}</span>
          </div>
          <Tabs base={`/admin/${id}`} owner={t.role === "owner"} />
        </div>
      </header>
      <AutoRefresh at={Date.now()} />
      <main className="page">{children}</main>
    </>
  );
}
