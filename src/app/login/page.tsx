import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isLocal, supabase } from "../../server/auth";

async function signIn() {
  "use server";
  if (isLocal()) redirect("/admin");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  const { data } = await (await supabase()).auth.signInWithOAuth({
    provider: "google", options: { redirectTo: `${proto}://${host}/auth/callback` },
  });
  redirect(data.url ?? "/login?failed=1");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ failed?: string }> }) {
  const { failed } = await searchParams;
  return (
    <main className="page narrow">
      <h1>Tournament admin</h1>
      <p>Sign in with the Google account that was invited to run the tournament.</p>
      {failed && <p className="error" role="alert">Sign-in didn't finish. Try again.</p>}
      <form action={signIn}><button className="btn primary big">Sign in with Google</button></form>
    </main>
  );
}
