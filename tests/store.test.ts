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
});
