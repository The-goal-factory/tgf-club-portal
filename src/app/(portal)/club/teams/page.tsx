import Link from "next/link";
import { requireRole } from "@/modules/auth/session";
import { countPlayersByTeam, listTeams } from "@/modules/clubs/queries";
import { listCoaches } from "@/modules/clubs/members";
import { listOrders } from "@/modules/orders/queries";
import { getClubSpend } from "@/modules/analytics/spend";
import { money } from "@/components/SpendBars";

const CLOSED = ["delivered", "rejected"];

/** Every team of the club at a glance: coach, players, orders and season purchases. */
export default async function ClubTeams() {
  const session = await requireRole("club_admin");
  const clubId = session.clubId ?? "";
  const [teams, coaches, orders, spend] = await Promise.all([
    listTeams(clubId),
    listCoaches(clubId),
    listOrders({ clubId }),
    getClubSpend({ clubId }),
  ]);
  const counts = await countPlayersByTeam(teams.map((t) => t.id));
  const spendByTeam = new Map((spend[0]?.teams ?? []).map((t) => [t.teamId, t.total]));

  return (
    <>
      <div>
        <p className="eyebrow">Your club</p>
        <h1>Teams</h1>
        <p className="muted">Open a team to see its orders, roster and coach.</p>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))" }}>
        {teams.map((t) => {
          const teamOrders = orders.filter((o) => o.team_id === t.id);
          const open = teamOrders.filter((o) => !CLOSED.includes(o.status)).length;
          const teamCoaches = coaches.filter((c) => c.team_id === t.id);
          return (
            <Link key={t.id} href={`/club/teams/${t.id}`} className="card team-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                <h2 style={{ margin: 0 }}>{t.name}</h2>
                <span className="muted" style={{ fontSize: 13 }}>Season {t.season?.name ?? "—"}</span>
              </div>
              <p className="muted" style={{ margin: "6px 0 14px", fontSize: 14 }}>
                Coach: {teamCoaches.length ? teamCoaches.map((c) => c.profile?.full_name || c.profile?.email).join(", ") : "not assigned yet"}
              </p>
              <div className="team-stats">
                <div><b>{counts.get(t.id) ?? 0}</b><span>Players</span></div>
                <div><b>{teamOrders.length}</b><span>Orders</span></div>
                <div><b>{open}</b><span>Open</span></div>
                <div><b>{money(spendByTeam.get(t.id) ?? 0)}</b><span>Purchased</span></div>
              </div>
            </Link>
          );
        })}
        {teams.length === 0 && <p className="card muted">Your club has no teams yet. The Goal Factory creates them.</p>}
      </div>
    </>
  );
}
