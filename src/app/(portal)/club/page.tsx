import Link from "next/link";
import { ClubCrest } from "@/components/ClubCrest";
import { Icon } from "@/components/Icon";
import { SegBar } from "@/components/Progress";
import { money } from "@/components/SpendBars";
import { requireRole } from "@/modules/auth/session";
import { countPlayersByTeam, getClub, listTeams } from "@/modules/clubs/queries";
import { listCoaches } from "@/modules/clubs/members";
import { listOrders } from "@/modules/orders/queries";
import { ApprovalList } from "@/components/ApprovalList";
import { orderProgress } from "@/modules/orders/progress";
import { getClubSpend } from "@/modules/analytics/spend";
import { clubPhoto } from "@/modules/clubs/photos";
import { listAwaitingPayment } from "@/modules/payments/demo";

const CLOSED = ["delivered", "rejected"];

/** Club overview (redesign: ClubOverview). */
export default async function ClubOverview() {
  const session = await requireRole("club_admin");
  const clubId = session.clubId ?? "";
  const [club, teams, orders, spendRows, coaches, toPay] = await Promise.all([
    getClub(clubId),
    listTeams(clubId),
    listOrders({ clubId }),
    getClubSpend({ clubId }),
    listCoaches(clubId),
    listAwaitingPayment({ clubId }),
  ]);
  const players = await countPlayersByTeam(teams.map((t) => t.id));
  const spend = spendRows[0];
  const photo = clubPhoto(club?.slug);
  const open = orders.filter((o) => !CLOSED.includes(o.status)).length;

  const moving = orders
    .map((o) => ({ o, p: orderProgress(o) }))
    .filter((x) => x.p.kind === "production" && x.o.status !== "delivered");
  const waiting = orders
    .filter((o) => o.status === "draft" || o.status === "changes_requested")
    .sort((a, b) => (a.status === "changes_requested" ? -1 : 0) - (b.status === "changes_requested" ? -1 : 0));
  const teamTotal = new Map((spend?.teams ?? []).map((t) => [t.teamId, t.total]));
  const maxTotal = Math.max(1, ...[...teamTotal.values()]);

  return (
    <>
      <header className="card card--dark hero-order">
        <div className="body" style={{ justifyContent: "center" }}>
          <div className="row" style={{ gap: 24, flexWrap: "wrap" }}>
            <ClubCrest club={club} size={88} />
            <div>
              <p className="eb" style={{ color: "var(--side-muted)" }}>Club overview · Season {spend?.season?.name ?? "—"}</p>
              <h1 className="h" style={{ fontSize: 56, marginTop: 10, color: "#fff" }}>{club?.name}</h1>
            </div>
          </div>
        </div>
        <div className="photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt={`${club?.name ?? "Club"} in TGF kits`} style={{ objectPosition: photo.position }} />
        </div>
      </header>

      <section className="totals" aria-label="Season totals">
        <div><div className="h">{teams.length}</div><p>Teams</p></div>
        <div><div className="h">{open}</div><p>Open orders</p></div>
        <div>
          <div className="h">{money(spend?.seasonTotal ?? 0)}</div>
          <p>Purchased this season</p>
          {(spend?.parentTotal ?? 0) > 0 && (
            <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
              Team orders {money(spend?.total ?? 0)} · Store sales {money(spend?.parentTotal ?? 0)} · both earn cashback
            </p>
          )}
        </div>
        <div className="dark"><div className="h">{money(spend?.cashback ?? 0)}</div><p>Cashback earned ({spend?.cashbackPercent ?? 0}%)</p></div>
      </section>

      <ApprovalList orders={orders} />

      {toPay.map((o) => (
        <div key={o.id} className="notice">
          <Icon name="card" />
          <div className="grow" style={{ minWidth: 220 }}>
            <strong>TGF-{o.order_number} · {o.title} is approved and waiting for payment.</strong>
            <div style={{ fontSize: 13 }}>{money(Number(o.total))} · Production starts as soon as it&apos;s paid.</div>
          </div>
          {o.invoice_url && <a className="btn btn--primary" href={o.invoice_url}>Pay now</a>}
        </div>
      ))}

      <section>
        <div className="row between" style={{ marginBottom: 16, flexWrap: "wrap" }}>
          <h2 className="h" style={{ fontSize: 26 }}>Orders in production</h2>
          <Link href="/club/orders" style={{ fontSize: 14, fontWeight: 600 }}>All team orders</Link>
        </div>
        {moving.length === 0 ? (
          <div className="card pad muted">Nothing in production right now. Orders show up here once they are paid and approved.</div>
        ) : (
          <div className="g" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 24 }}>
            {moving.map(({ o, p }) => (
              <Link key={o.id} href={`/club/orders/${o.id}`} className="card prodcard">
                <div className="row between" style={{ fontSize: 13, color: "var(--muted)" }}>
                  <span className="mono">TGF-{o.order_number}</span>
                  <span>{o.team?.name}</span>
                </div>
                <div style={{ marginTop: 6, fontSize: 17, fontWeight: 600 }}>{o.title}</div>
                <div style={{ marginTop: 20, fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>Stage {p.step} of {p.total}</div>
                <div className="h" style={{ fontSize: 36, marginTop: 2 }}>{p.name}</div>
                <div style={{ marginTop: 16 }}><SegBar filled={p.step} total={p.total} /></div>
                <div className="row between" style={{ marginTop: 16, fontSize: 14 }}><span className="muted">Estimated delivery</span><strong>{p.eta}</strong></div>
                <div className="row between" style={{ marginTop: 4, fontSize: 14 }}><span className="muted">Total</span><strong>{money(Number(o.total))}</strong></div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="h" style={{ fontSize: 26, marginBottom: 16 }}>Waiting on your coaches</h2>
        {waiting.length === 0 ? (
          <div className="card pad muted">No drafts or changes pending. Your coaches are up to date.</div>
        ) : (
          <ul className="waitlist">
            {waiting.map((o) => (
              <li key={o.id} className={o.status === "changes_requested" ? "err" : ""}>
                <Link href={`/club/orders/${o.id}`}>
                  <span className="mono">TGF-{o.order_number}</span>
                  <span style={{ flex: "1 1 240px", fontWeight: 600 }}>{o.title}</span>
                  {o.status === "changes_requested" ? (
                    <span style={{ fontSize: 14, color: "var(--err)", fontWeight: 600 }}>Changes requested · back with the coach</span>
                  ) : (
                    <span className="muted" style={{ fontSize: 14 }}>Draft · not submitted</span>
                  )}
                  <span style={{ fontSize: 14 }}>{money(Number(o.total))}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="h" style={{ fontSize: 26 }}>Teams and cashback</h2>
        <p className="muted" style={{ margin: "6px 0 16px", fontSize: 14 }}>Approved team orders count toward your cashback, paid out at the end of the season.</p>
        <div className="tblwrap">
          <table style={{ minWidth: 720 }}>
            <thead>
              <tr><th>Team</th><th>Coach</th><th className="r">Players</th><th className="r">Orders</th><th style={{ width: "30%" }}>Purchased this season</th></tr>
            </thead>
            <tbody>
              {teams.map((t) => {
                const total = teamTotal.get(t.id) ?? 0;
                const names = coaches.filter((c) => c.team_id === t.id).map((c) => c.profile?.full_name || c.profile?.email).join(", ");
                return (
                  <tr key={t.id}>
                    <td><Link href={`/club/teams/${t.id}`} style={{ fontWeight: 600 }}>{t.name}</Link></td>
                    <td className="muted">{names || "Not assigned"}</td>
                    <td className="r">{players.get(t.id) ?? 0}</td>
                    <td className="r">{orders.filter((o) => o.team_id === t.id).length}</td>
                    <td>
                      <div className="row" style={{ gap: 12 }}>
                        <span aria-hidden style={{ flex: 1, height: 6, background: "var(--soft)" }}>
                          <span style={{ display: "block", height: 6, width: `${(total / maxTotal) * 100}%`, background: "var(--ink)" }} />
                        </span>
                        <strong style={{ minWidth: 84, textAlign: "right" }}>{money(total)}</strong>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
