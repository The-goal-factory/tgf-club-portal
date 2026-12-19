import { ClubCrest } from "@/components/ClubCrest";
import Link from "next/link";
import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { countPlayers, getClub, getTeam } from "@/modules/clubs/queries";
import { listOrders } from "@/modules/orders/queries";
import { COUNTED_STATUSES } from "@/modules/analytics/spend";
import { money } from "@/components/SpendBars";
import { listAwaitingPayment } from "@/modules/payments/demo";

export default async function CoachDashboard() {
  const session = await requireRole("coach");
  if (!session.teamId) return <div className="card">Your account is not assigned to a team yet.</div>;

  const [team, players, orders, toPay] = await Promise.all([
    getTeam(session.teamId),
    countPlayers(session.teamId),
    listOrders({ teamId: session.teamId }),
    listAwaitingPayment({ teamId: session.teamId }),
  ]);
  const club = team ? await getClub(team.club_id) : null;
  const pending = orders.filter((o) => ["submitted", "changes_requested", "payment_pending"].includes(o.status)).length;
  const needsFix = orders.find((o) => o.status === "changes_requested");
  const purchased = orders.filter((o) => COUNTED_STATUSES.includes(o.status)).reduce((s, o) => s + Number(o.total ?? 0), 0);

  return (
    <>
      <section className="card hero">
        <ClubCrest club={club} />
        <div>
          <p className="eyebrow">Welcome back, coach</p>
          <h1>{club?.name}</h1>
          <p className="muted">
            {team?.name} · Season {team?.season?.name ?? "—"} · Coach {session.fullName}
          </p>
        </div>
      </section>

      {toPay.map((o) => (
        <div key={o.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", borderColor: "var(--gold)" }}>
          <span><b>TGF-{o.order_number} is approved.</b> Pay {money(Number(o.total))} to start production.</span>
          {o.invoice_url && <a className="btn primary" href={o.invoice_url}>Pay now</a>}
        </div>
      ))}

      {needsFix && (
        <p className="alert">TGF asked for changes on TGF-{needsFix.order_number}. Open it from Orders to fix it.</p>
      )}

      <div className="grid">
        <div className="card stat"><div className="n">{players}</div><span className="muted">Players</span></div>
        <div className="card stat"><div className="n">{orders.length}</div><span className="muted">Orders</span></div>
        <div className="card stat"><div className="n">{pending}</div><span className="muted">Pending</span></div>
        <div className="card stat"><div className="n">{money(purchased)}</div><span className="muted">Team purchases (count toward club cashback)</span></div>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="eyebrow">Quick actions</p>
        <div className="grid">
          <Link className="btn primary" href="/coach/orders/new" style={{ padding: 16 }}>Order by player</Link>
          <Link className="btn" href="/coach/orders/new?type=quick" style={{ padding: 16 }}>Quick order (sizes only)</Link>
          <Link className="btn" href="/coach/roster" style={{ padding: 16 }}>Manage roster</Link>
          <Link className="btn" href="/coach/products" style={{ padding: 16 }}>Club products</Link>
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="eyebrow">Your orders · status and estimated delivery</p>
        <OrdersTable orders={orders.slice(0, 5)} linkBase="/coach/orders" />
      </section>
    </>
  );
}
