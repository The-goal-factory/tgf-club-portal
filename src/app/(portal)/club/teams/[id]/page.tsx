import Link from "next/link";
import { notFound } from "next/navigation";
import { OrdersProgressTable } from "@/components/OrdersProgressTable";
import { money } from "@/components/SpendBars";
import { requireRole } from "@/modules/auth/session";
import { getTeam, listPlayers } from "@/modules/clubs/queries";
import { listCoaches } from "@/modules/clubs/members";
import { listOrders } from "@/modules/orders/queries";
import { getClubSpend } from "@/modules/analytics/spend";

const CLOSED = ["delivered", "rejected"];

/** One team for the club admin (redesign: TeamDetail). Read-only. */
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
  const names = coaches.filter((c) => c.team_id === id).map((c) => c.profile?.full_name || c.profile?.email);

  return (
    <>
      <header className="row between" style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
        <div>
          <p className="eb"><Link href="/club/teams">Teams</Link> · Season {team.season?.name ?? "—"}</p>
          <h1 className="h" style={{ fontSize: 56, marginTop: 10 }}>{team.name}</h1>
          <p className="muted" style={{ margin: "10px 0 0" }}>Coach: {names.length ? names.join(", ") : "not assigned yet"}</p>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {/* Plain links: the switch sets the working team (a cookie), so it must not be prefetched. */}
          <a href={`/coach/switch?team=${team.id}&next=/coach/roster`} className="btn">Edit roster</a>
          <a href={`/coach/switch?team=${team.id}&next=/coach/orders/new`} className="btn btn--primary">New order</a>
          <Link href="/club/coaches" className="btn btn--quiet">Invite or change coaches</Link>
        </div>
      </header>

      <section className="totals">
        <div><div className="h">{players.length}</div><p>Players</p></div>
        <div><div className="h">{orders.length}</div><p>Orders</p></div>
        <div><div className="h">{open}</div><p>Open orders</p></div>
        <div><div className="h">{money(purchased)}</div><p>Purchased this season</p></div>
      </section>

      <section>
        <h2 className="h" style={{ fontSize: 26, marginBottom: 16 }}>Orders</h2>
        <OrdersProgressTable orders={orders} linkBase="/club/orders" showTeam={false} />
      </section>

      <section>
        <h2 className="h" style={{ fontSize: 26 }}>Roster</h2>
        <p className="muted" style={{ margin: "6px 0 16px", fontSize: 14 }}>Managed by the coach. Saved sizes fill new orders automatically.</p>
        {players.length === 0 ? (
          <div className="card pad muted">No players yet.</div>
        ) : (
          <div className="tblwrap">
            <table>
              <thead><tr><th>#</th><th>Player</th><th>Jersey</th><th>Shorts</th></tr></thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{p.jersey_number ?? "—"}</td>
                    <td>{p.first_name} {p.last_name}</td>
                    <td className="mono">{p.jersey_size ?? "—"}</td>
                    <td className="mono">{p.shorts_size ?? "—"}</td>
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
