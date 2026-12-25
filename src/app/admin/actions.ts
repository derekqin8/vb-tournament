"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { canCreate, getEmail, isLocal, requireEmail, supabase } from "../../server/auth";
import { getQuery } from "../../server/db";
import * as store from "../../server/store";
import { CommandError, commandSchema } from "../../tournament/commands";
import { newTournament } from "../../tournament/state";

export type Result = { error?: string };

async function guard(id: string, work: () => Promise<void>): Promise<Result> {
  try {
    await work();
  } catch (error) {
    if (error instanceof CommandError) return { error: error.message };
    console.error(error);
    return { error: "That didn't save. Check your connection and try again." };
  }
  revalidatePath(`/admin/${id}`, "layout");
  return {};
}

export async function act(id: string, input: unknown): Promise<Result> {
  const email = await getEmail();
  if (!email) return { error: "You've been signed out. Sign in again." };
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check what you entered." };
  return guard(id, async () => store.runCommand(await getQuery(), id, email, parsed.data, Date.now()));
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(80), date: z.iso.date(), copyFrom: z.string().max(64).optional(),
});

export async function create(_: Result, form: FormData): Promise<Result> {
  const email = await requireEmail();
  if (!canCreate(email)) return { error: "Your account can't create tournaments." };
  const parsed = createSchema.safeParse({
    name: form.get("name"), date: form.get("date"), copyFrom: form.get("copyFrom") || undefined,
  });
  if (!parsed.success) return { error: "Enter a name and a date." };
  const q = await getQuery();
  const { name, date, copyFrom } = parsed.data;
  const source = copyFrom ? await store.loadTournament(q, copyFrom, email) : undefined;
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const id = await store.createTournament(q, { name, date, email, state: newTournament(seed, source?.state.settings) });
  redirect(`/admin/${id}/setup`);
}

async function ownerOnly(id: string): Promise<void> {
  const email = await getEmail();
  const t = email && (await store.loadTournament(await getQuery(), id, email));
  if (!t || t.role !== "owner") throw new CommandError("Only the owner can manage helpers.");
}

export async function invite(id: string, email: string): Promise<Result> {
  return guard(id, async () => {
    await ownerOnly(id);
    const parsed = z.email().safeParse(email.trim().toLowerCase());
    if (!parsed.success) throw new CommandError("Enter a valid email address.");
    await store.addHelper(await getQuery(), id, parsed.data);
  });
}

export async function uninvite(id: string, email: string): Promise<Result> {
  return guard(id, async () => {
    await ownerOnly(id);
    await store.removeHelper(await getQuery(), id, email);
  });
}

export async function signOut(): Promise<void> {
  if (!isLocal()) await (await supabase()).auth.signOut();
  redirect("/login");
}
