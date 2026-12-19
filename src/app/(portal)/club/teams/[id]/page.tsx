import Link from "next/link";
import { notFound } from "next/navigation";
import { OrdersTable } from "@/components/OrdersTable";
import { money } from "@/components/SpendBars";
import { requireRole } from "@/modules/auth/session";
import { getTeam, listPlayers } from "@/modules/clubs/queries";
import { listCoaches } from "@/modules/clubs/members";
import { listOrders } from "@/modules/orders/queries";
import { getClubSpend } from "@/modules/analytics/spend";

const CLOSED = ["delivered", "rejected"];

/** One team for the club admin: its orders first, then roster and coach. Read-only. */
export default async function ClubTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireRole("club_admin");
  const { id } = await params;
  const team = await getTeam(id);
  if (!team || team.club_id !== session.clubId) notFound();

  const [orders, players, coaches, spend] = await Promise.all([
    listOrders({ teamId: id }),
    listPlayers(id),
    listCoaches(team.club_id),
    getClubSpend({ clubId: team.club_id }),
  ]);
  const open = orders.filter((o) => !CLOSED.includes(o.status)).length;
  const purchased = spend[0]?.teams.find((t) => t.teamId === id)?.total ?? 0;
  const teamCoaches = coaches.filter((c) => c.team_id === id);

  return (
    <>
      <div>
        <p className="eyebrow"><Link href="/club/teams">Teams</Link> · Season {team.season?.name ?? "—"}</p>
        <h1>{team.name}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          Coach: {teamCoaches.length ? teamCoaches.map((c) => c.profile?.full_name || c.profile?.email).join(", ") : "not assigned yet"}
          {" · "}<Link href="/club/coaches">Invite or change coaches</Link>
        </p>
      </div>

      <div className="grid">
        <div className="card stat"><div className="n">{players.length}</div><span className="muted">Players</span></div>
        <div className="card stat"><div className="n">{orders.length}</div><span className="muted">Orders</span></div>
        <div className="card stat"><div className="n">{open}</div><span className="muted">Open orders</span></div>
        <div className="card stat"><div className="n">{money(purchased)}</div><span className="muted">Purchased this season</span></div>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="eyebrow">Orders</p>
        <OrdersTable orders={orders} linkBase="/club/orders" />
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="eyebrow">Roster · managed by the coach</p>
        {players.length === 0 ? (
          <div className="card muted">No players yet.</div>
        ) : (
          <div className="tblwrap">
            <table>
              <thead><tr><th>#</th><th>Player</th><th>Jersey size</th><th>Shorts size</th></tr></thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.jersey_number ?? "—"}</b></td>
                    <td>{p.first_name} {p.last_name}</td>
                    <td>{p.jersey_size ?? "—"}</td>
                    <td>{p.shorts_size ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
