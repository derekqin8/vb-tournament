"use server";

import { revalidatePath } from "next/cache";
import { getQuery } from "../../../server/db";
import { runPlayerCommand } from "../../../server/store";
import { CommandError } from "../../../tournament/commands";
import { playerCommandSchema } from "../../../tournament/player";

/** The token is the only proof of who is asking, so it's checked on every call. */
export async function playerAct(token: unknown, input: unknown): Promise<{ error?: string }> {
  const parsed = playerCommandSchema.safeParse(input);
  if (typeof token !== "string" || !parsed.success) return { error: "Check what you entered." };
  try {
    await runPlayerCommand(await getQuery(), token, parsed.data, Date.now());
  } catch (error) {
    if (error instanceof CommandError) return { error: error.message };
    console.error(error);
    return { error: "That didn't save. Try again." };
  }
  revalidatePath("/p/[token]", "page");
  return {};
}
