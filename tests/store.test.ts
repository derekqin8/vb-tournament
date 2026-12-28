import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { embedded, type Query } from "../src/server/db";
import * as store from "../src/server/store";
import { newTournament } from "../src/tournament/state";

let q: Query;
let id: string;
beforeAll(async () => {
  q = await embedded(new PGlite());
  id = await store.createTournament(q, { name: "Winter", date: "2027-01-09", state: newTournament(5), email: "owner@x.com" });
});

describe("store", () => {
  it("shows a tournament only to its admins", async () => {
    expect(await store.loadTournament(q, id, "owner@x.com")).toMatchObject({ name: "Winter", date: "2027-01-09", role: "owner", version: 1 });
    expect(await store.loadTournament(q, id, "other@x.com")).toBeUndefined();
    expect(await store.listTournaments(q, "other@x.com")).toEqual([]);
    await expect(store.runCommand(q, id, "other@x.com", { type: "openCheckIn" }, 0)).rejects.toThrow("access");
  });
  it("lets helpers in and out, but never removes the owner", async () => {
    await store.addHelper(q, id, "helper@x.com");
    expect((await store.loadTournament(q, id, "helper@x.com"))?.role).toBe("helper");
    await store.removeHelper(q, id, "helper@x.com");
    await store.removeHelper(q, id, "owner@x.com");
    expect(await store.listAdmins(q, id)).toEqual([{ email: "owner@x.com", role: "owner" }]);
  });
  it("keeps every change when several arrive at once, with history", async () => {
    await Promise.all(["A", "B", "C"].map((n) =>
      store.runCommand(q, id, "owner@x.com", { type: "addPlayers", names: [n] }, 0)));
    const t = await store.loadTournament(q, id, "owner@x.com");
    expect(t?.state.players.map((p) => p.name).sort()).toEqual(["A", "B", "C"]);
    expect(new Set(t?.state.players.map((p) => p.id)).size).toBe(3);
    expect(t?.version).toBe(4);
    expect((await store.listActivity(q, id)).map((a) => a.summary).sort()).toEqual(["Added A", "Added B", "Added C"]);
  });
  it("saves nothing when a command is refused", async () => {
    await expect(store.runCommand(q, id, "owner@x.com", { type: "startLadder" }, 0)).rejects.toThrow();
    expect((await store.loadTournament(q, id, "owner@x.com"))?.version).toBe(4);
  });
  it("gives each player a private link that can be replaced", async () => {
    const people = async () => (await store.loadTournament(q, id, "owner@x.com"))!.state.players;
    const [a, b] = await people();
    expect(a.token).toMatch(/^[\w-]{22}$/);
    expect(a.token).not.toBe(b.token);
    expect((await store.loadByToken(q, a.token!))?.playerId).toBe(a.id);
    expect(await store.loadByToken(q, "")).toBeUndefined();
    expect(await store.loadByToken(q, "A".repeat(22))).toBeUndefined();
    await store.runCommand(q, id, "owner@x.com", { type: "replaceLink", playerId: a.id }, 0);
    expect(await store.loadByToken(q, a.token!)).toBeUndefined();
    const [fresh, other] = await people();
    expect((await store.loadByToken(q, fresh.token!))?.playerId).toBe(a.id);
    expect(other.token).toBe(b.token);
  });
  it("lets a link act only for its own player, and keeps the link out of the history", async () => {
    await store.runCommand(q, id, "owner@x.com", { type: "openCheckIn" }, 0);
    const before = (await store.loadTournament(q, id, "owner@x.com"))!.state.players;
    // Several people often check in at the same moment.
    await Promise.all(before.map((p) => store.runPlayerCommand(q, p.token!, { type: "checkIn" }, 0)));
    const t = (await store.loadTournament(q, id, "owner@x.com"))!;
    expect(t.state.players.map((p) => p.status)).toEqual(before.map(() => "checked_in"));
    const [latest] = await store.listActivity(q, id);
    expect(latest.summary).toBe(`${latest.actor} checked in`);
    const log = await q<{ command: unknown }>("select command from activity");
    for (const p of before) expect(JSON.stringify(log)).not.toContain(p.token);
    await expect(store.runPlayerCommand(q, "B".repeat(22), { type: "checkIn" }, 0)).rejects.toThrow("no longer works");
    await store.runPlayerCommand(q, before[0].token!, { type: "checkIn" }, 0);
    expect((await store.loadTournament(q, id, "owner@x.com"))!.version).toBe(t.version);
  });
});
