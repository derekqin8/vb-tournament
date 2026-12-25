import { notFound } from "next/navigation";
import { Helpers } from "../../../../components/helpers";
import { requireTournament } from "../../../../server/auth";
import { getQuery } from "../../../../server/db";
import { listAdmins } from "../../../../server/store";

export default async function HelpersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await requireTournament(id);
  if (t.role !== "owner") notFound();
  return (
    <section>
      <h1>Helpers</h1>
      <p>Helpers can do everything except invite or remove other helpers. They sign in with the Google account for the address you add. No email is sent, so share the link yourself.</p>
      <Helpers id={id} people={await listAdmins(await getQuery(), id)} />
    </section>
  );
}
