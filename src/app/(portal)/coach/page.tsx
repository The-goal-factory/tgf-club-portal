import Link from "next/link";
import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { countPlayers, getClub, getTeam } from "@/modules/clubs/queries";
import { listOrders } from "@/modules/orders/queries";

export default async function CoachDashboard() {
  const session = await requireRole("coach");
  if (!session.teamId) return <div className="card">Your account is not assigned to a team yet.</div>;

  const [team, players, orders] = await Promise.all([
    getTeam(session.teamId),
    countPlayers(session.teamId),
    listOrders({ teamId: session.teamId }),
  ]);
  const club = team ? await getClub(team.club_id) : null;
  const pending = orders.filter((o) => ["submitted", "changes_requested", "payment_pending"].includes(o.status)).length;
  const needsFix = orders.find((o) => o.status === "changes_requested");

  return (
    <>
      <section className="card hero">
        <div className="crest" style={{ background: club?.color ?? "#333" }} aria-hidden>
          {club?.short_name ?? "TGF"}
        </div>
        <div>
          <p className="eyebrow">Welcome back, coach</p>
          <h1>{club?.name}</h1>
          <p className="muted">
            {team?.name} · Season {team?.season?.name ?? "—"} · Coach {session.fullName}
          </p>
        </div>
      </section>

      {needsFix && (
        <p className="alert">TGF asked for changes on TGF-{needsFix.order_number}. Open it from Orders to fix it.</p>
      )}

      <div className="grid">
        <div className="card stat"><div className="n">{players}</div><span className="muted">Players</span></div>
        <div className="card stat"><div className="n">{orders.length}</div><span className="muted">Orders</span></div>
        <div className="card stat"><div className="n">{pending}</div><span className="muted">Pending</span></div>
      </div>

      <Link className="btn primary" href="/coach/orders/new" style={{ padding: 18, fontFamily: "var(--font-display)", fontSize: 20, textTransform: "uppercase" }}>
        Create new team order
      </Link>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="eyebrow">Recent orders</p>
        <OrdersTable orders={orders.slice(0, 5)} linkBase="/coach/orders" />
      </section>
    </>
  );
}
