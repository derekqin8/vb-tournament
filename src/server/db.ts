import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type Query = <T>(sql: string, params?: unknown[]) => Promise<T[]>;

async function connect(): Promise<Query> {
  if (process.env.DATABASE_URL) {
    const { default: postgres } = await import("postgres");
    // Supabase's transaction pooler supports neither prepared statements nor pipelining,
    // which can hang queries or mix up their results.
    const sql = postgres(process.env.DATABASE_URL, { prepare: false, max_pipeline: 1, max: 3, ssl: "require" });
    return async (text, params = []) => [...(await sql.unsafe(text, params as never[]))] as never;
  }
  if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is not set");
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(".data", { recursive: true });
  return embedded(new PGlite(join(".data", "db")));
}

/** An embedded Postgres with the same tables, for local development and tests. */
export async function embedded(db: import("@electric-sql/pglite").PGlite): Promise<Query> {
  await db.exec(await readFile(join(process.cwd(), "supabase/migrations/0001_init.sql"), "utf8"));
  return async (text, params = []) => (await db.query(text, params)).rows as never;
}

// Kept across hot reloads, because the embedded database allows only one connection.
const shared = globalThis as typeof globalThis & { __query?: Promise<Query> };

export async function getQuery(): Promise<Query> {
  shared.__query ??= connect();
  try {
    return await shared.__query;
  } catch (error) {
    shared.__query = undefined;
    throw error;
  }
}
