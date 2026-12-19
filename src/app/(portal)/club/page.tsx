import Link from "next/link";
import { ClubCrest } from "@/components/ClubCrest";
import { requireRole } from "@/modules/auth/session";
import { getClub, listTeams } from "@/modules/clubs/queries";
import { listOrders } from "@/modules/orders/queries";
import { getClubSpend } from "@/modules/analytics/spend";
import { SpendBars, money } from "@/components/SpendBars";
import { listAwaitingPayment } from "@/modules/payments/demo";

export default async function ClubOverview() {
  const session = await requireRole("club_admin");
  const clubId = session.clubId ?? "";
  const [club, teams, orders, spendRows] = await Promise.all([
    getClub(clubId),
    listTeams(clubId),
    listOrders({ clubId }),
    getClubSpend({ clubId }),
  ]);
  const toPay = await listAwaitingPayment({ clubId });
  const spend = spendRows[0];
  const open = orders.filter((o) => !["delivered", "rejected"].includes(o.status)).length;

  return (
    <>
      <section className="card hero">
        <ClubCrest club={club} />
        <div>
          <p className="eyebrow">Club admin · {session.fullName}</p>
          <h1>{club?.name}</h1>
        </div>
      </section>
      {toPay.map((o) => (
        <div key={o.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", borderColor: "var(--gold)" }}>
          <span><b>TGF-{o.order_number} · {o.title}</b> is approved and waiting for payment ({money(Number(o.total))}).</span>
          {o.invoice_url && <a className="btn primary" href={o.invoice_url}>Pay now</a>}
        </div>
      ))}
      <div className="grid">
        <div className="card stat"><div className="n">{teams.length}</div><span className="muted">Teams</span></div>
        <div className="card stat"><div className="n">{open}</div><span className="muted">Open orders</span></div>
      </div>
      {spend && (
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <p className="eyebrow">Season {spend.season?.name ?? ""} · purchases and cashback</p>
            <div className="grid" style={{ marginTop: 10 }}>
              <div className="stat"><div className="n">{money(spend.total)}</div><span className="muted">Purchased this season</span></div>
              <div className="stat"><div className="n" style={{ color: "var(--gold)" }}>{money(spend.cashback)}</div><span className="muted">Cashback earned ({spend.cashbackPercent}%)</span></div>
              <div className="stat"><div className="n">{money(spend.pipeline)}</div><span className="muted">In progress</span></div>
            </div>
          </div>
          <SpendBars teams={spend.teams} />
          <small className="muted">Approved team orders count toward your cashback, paid out at the end of the season.</small>
        </section>
      )}
      <div className="tblwrap">
        <table>
          <thead><tr><th>Team</th><th>Age group</th><th>Season</th></tr></thead>
          <tbody>
            {teams.map((t) => (
              <tr key={t.id}><td><Link href={`/club/teams/${t.id}`}><b>{t.name}</b></Link></td><td>{t.age_group}</td><td>{t.season?.name ?? "—"}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
