import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { getQuery } from "./db";
import { loadTournament, type Loaded } from "./store";

export const LOCAL_ADMIN = "local@admin";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Without Supabase keys, local development signs in as a stand-in admin. Never in production. */
export const isLocal = (): boolean => !url && process.env.NODE_ENV === "development";

export async function supabase() {
  if (!url || !key) throw new Error("Supabase keys are not set");
  const jar = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) jar.set(name, value, options);
        } catch {
          // Pages can't set cookies. The proxy refreshes the session instead.
        }
      },
    },
  });
}

export const getEmail = cache(async (): Promise<string | null> => {
  await connection();
  if (isLocal()) return LOCAL_ADMIN;
  const { data } = await (await supabase()).auth.getUser();
  return data.user?.email?.toLowerCase() ?? null;
});

export function canCreate(email: string): boolean {
  if (isLocal()) return true;
  return (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean).includes(email);
}

export async function requireEmail(): Promise<string> {
  return (await getEmail()) ?? redirect("/login");
}

/** For pages: the tournament if the signed-in person may manage it, otherwise "not found". */
export const requireTournament = cache(async (id: string): Promise<Loaded & { email: string }> => {
  const email = await requireEmail();
  const t = await loadTournament(await getQuery(), id, email);
  return t ? { ...t, email } : notFound();
});
