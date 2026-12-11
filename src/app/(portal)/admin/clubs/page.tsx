import Link from "next/link";
import { Notice } from "@/components/Notice";
import { requireRole } from "@/modules/auth/session";
import { listClubs, listTeams } from "@/modules/clubs/queries";
import { createClubAction } from "./actions";
import { ClubFields } from "./ClubFields";

export default async function AdminClubs({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireRole("tgf_admin");
  const { ok, error } = await searchParams;
  const [clubs, teams] = await Promise.all([listClubs(), listTeams()]);

  return (
    <>
      <div>
        <p className="eyebrow">{clubs.length} clubs</p>
        <h1>Clubs & Teams</h1>
      </div>

      <Notice ok={ok} error={error} />

      <div className="grid">
        {clubs.map((c) => (
          <Link
            key={c.id}
            href={`/admin/clubs/${c.id}`}
            className="card"
            style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none", color: "inherit" }}
          >
            <div className="crest" style={{ background: c.color ?? "#333", width: 40, height: 40, fontSize: 14 }} aria-hidden>
              {c.short_name}
            </div>
            <div>
              <b>{c.name}</b>
              <div className="muted" style={{ fontSize: 13 }}>
                {teams.filter((t) => t.club_id === c.id).length} teams · {c.shopify_tag}
              </div>
            </div>
          </Link>
        ))}
      </div>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Add a club</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          After creating it you can add its season, teams and people from the club page.
        </p>
        <form action={createClubAction}>
          <ClubFields />
          <button className="btn primary" type="submit" style={{ marginTop: 14 }}>
            Create club
          </button>
        </form>
      </section>
    </>
  );
}
