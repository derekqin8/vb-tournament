import { headers } from "next/headers";

/** The address players should use. Live, that's the public site, even if the admin opened one deployment directly. */
export async function siteUrl(): Promise<string> {
  const { VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  if (VERCEL_ENV === "production" && VERCEL_PROJECT_PRODUCTION_URL) return `https://${VERCEL_PROJECT_PRODUCTION_URL}`;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}
