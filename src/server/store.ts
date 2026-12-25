import type { Command } from "../tournament/commands";
import { applyCommand, CommandError } from "../tournament/commands";
import { describeCommand } from "../tournament/describe";
import type { TournamentState } from "../tournament/state";
import type { Query } from "./db";

export type Role = "owner" | "helper";
export interface TournamentInfo { id: string; name: string; date: string; role: Role }
export interface Loaded extends TournamentInfo { state: TournamentState; version: number }
export interface Activity { at: string; actor: string; summary: string; type: string }

export function listTournaments(q: Query, email: string) {
  return q<TournamentInfo & { stage: string }>(
    `select t.id, t.name, to_char(t.event_date, 'YYYY-MM-DD') as date, a.role, t.state->>'stage' as stage
     from tournaments t join tournament_admins a on a.tournament_id = t.id
     where a.email = $1 order by t.event_date desc, t.created_at desc`, [email]);
}

/** Returns nothing unless this person is an admin of the tournament. */
export async function loadTournament(q: Query, id: string, email: string): Promise<Loaded | undefined> {
  const [row] = await q<Loaded>(
    `select t.id, t.name, to_char(t.event_date, 'YYYY-MM-DD') as date, a.role, t.state, t.version
     from tournaments t join tournament_admins a on a.tournament_id = t.id
     where t.id = $1 and a.email = $2`, [id, email]);
  return row;
}

export async function createTournament(
  q: Query, input: { name: string; date: string; state: TournamentState; email: string },
): Promise<string> {
  const [row] = await q<{ id: string }>(
    `with t as (
       insert into tournaments (name, event_date, state) values ($1, $2::text::date, $3::text::jsonb) returning id
     ), a as (
       insert into tournament_admins (tournament_id, email, role) select id, $4, 'owner' from t
     ) select id from t`, [input.name, input.date, JSON.stringify(input.state), input.email]);
  return row.id;
}

/** Applies one admin action. If someone else got in first, tries again on their result. */
export async function runCommand(q: Query, id: string, email: string, command: Command, now: number): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const t = await loadTournament(q, id, email);
    if (!t) throw new CommandError("You don't have access to this tournament.");
    const next = applyCommand(t.state, command, now);
    const saved = await q(
      `with t as (
         update tournaments set state = $1::text::jsonb, version = version + 1
         where id = $2 and version = $3 returning id
       ) insert into activity (tournament_id, actor, summary, command)
         select id, $4, $5, $6::text::jsonb from t returning tournament_id`,
      [JSON.stringify(next), id, t.version, email, describeCommand(t.state, next, command), JSON.stringify(command)]);
    if (saved.length) return;
  }
  throw new CommandError("Someone else is making changes. Try again.");
}

export function listActivity(q: Query, id: string, limit = 200) {
  return q<Activity>(
    `select to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at, actor, summary, command->>'type' as type
     from activity where tournament_id = $1 order by id desc limit $2::int`, [id, limit]);
}

export function listAdmins(q: Query, id: string) {
  return q<{ email: string; role: Role }>(
    "select email, role from tournament_admins where tournament_id = $1 order by role desc, email", [id]);
}
export const addHelper = (q: Query, id: string, email: string) =>
  q("insert into tournament_admins (tournament_id, email, role) values ($1, $2, 'helper') on conflict do nothing", [id, email]);
export const removeHelper = (q: Query, id: string, email: string) =>
  q("delete from tournament_admins where tournament_id = $1 and email = $2 and role = 'helper'", [id, email]);
