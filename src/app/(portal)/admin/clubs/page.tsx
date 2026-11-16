import { requireRole } from "@/modules/auth/session";
import { listClubs, listTeams } from "@/modules/clubs/queries";

export default async function AdminClubs() {
  await requireRole("tgf_admin");
  const [clubs, teams] = await Promise.all([listClubs(), listTeams()]);

  return (
    <>
      <div>
        <p className="eyebrow">Phase 3 adds creating clubs, teams and invitations</p>
        <h1>Clubs & Teams</h1>
      </div>
      <div className="grid">
        {clubs.map((c) => (
          <div key={c.id} className="card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <div className="crest" style={{ background: c.color ?? "#333", width: 40, height: 40, fontSize: 14 }} aria-hidden>
              {c.short_name}
            </div>
            <div>
              <b>{c.name}</b>
              <div className="muted" style={{ fontSize: 13 }}>
                {teams.filter((t) => t.club_id === c.id).length} teams · {c.shopify_tag}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
