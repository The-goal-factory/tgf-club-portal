import { requireRole } from "@/modules/auth/session";
import { getClub, listTeams } from "@/modules/clubs/queries";
import { listOrders } from "@/modules/orders/queries";

export default async function ClubOverview() {
  const session = await requireRole("club_admin");
  const clubId = session.clubId ?? "";
  const [club, teams, orders] = await Promise.all([getClub(clubId), listTeams(clubId), listOrders({ clubId })]);
  const open = orders.filter((o) => !["delivered", "rejected"].includes(o.status)).length;

  return (
    <>
      <section className="card hero">
        <div className="crest" style={{ background: club?.color ?? "#333" }} aria-hidden>{club?.short_name}</div>
        <div>
          <p className="eyebrow">Club admin · {session.fullName}</p>
          <h1>{club?.name}</h1>
        </div>
      </section>
      <div className="grid">
        <div className="card stat"><div className="n">{teams.length}</div><span className="muted">Teams</span></div>
        <div className="card stat"><div className="n">{open}</div><span className="muted">Open orders</span></div>
      </div>
      <div className="tblwrap">
        <table>
          <thead><tr><th>Team</th><th>Age group</th><th>Season</th></tr></thead>
          <tbody>
            {teams.map((t) => (
              <tr key={t.id}><td><b>{t.name}</b></td><td>{t.age_group}</td><td>{t.season?.name ?? "—"}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
