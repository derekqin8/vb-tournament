"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function Tabs({ base, owner }: { base: string; owner: boolean }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  const tabs = [["", "Live"], ["/roster", "Roster"], ["/standings", "Standings"], ["/matches", "Matches"], ["/setup", "Settings"], ...(owner ? [["/helpers", "Helpers"]] : [])];
  return (
    <nav className="tabs" ref={nav} aria-label="Tournament">
      {tabs.map(([to, label]) => <Link key={to} href={base + to} aria-current={path === base + to ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}
