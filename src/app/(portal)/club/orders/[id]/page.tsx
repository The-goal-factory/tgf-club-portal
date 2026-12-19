import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/Notice";
import { OrderTimeline } from "@/components/OrderTimeline";
import { Summary, summary } from "@/components/OrderSummary";
import { StatusPill } from "@/components/StatusPill";
import { requireRole } from "@/modules/auth/session";
import { getOrderForm } from "@/modules/orders/form";
import { STATUS_LABEL } from "@/modules/orders/status";
import { orderTracking } from "@/modules/orders/tracking";
import { getPayment } from "@/modules/payments/demo";
import { getTeam } from "@/modules/clubs/queries";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (d: string) =>
  new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

/** Club admins follow every team order of their club: read-only, with status, tracking and payment. */
export default async function ClubOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireRole("club_admin");
  const [{ id }, { ok, error }] = await Promise.all([params, searchParams]);
  const [form, payment] = await Promise.all([getOrderForm(id, null), getPayment(id)]);
  if (!form || form.order.clubId !== session.clubId) notFound();

  const { order } = form;
  const team = await getTeam(order.teamId);
  const rows = summary(form);
  const sizeName = new Map(form.items.flatMap((i) => i.sizes.map((s) => [s.variantId, s.size] as const)));
  const onOrder = new Set(form.lines.map((l) => l.itemId));
  const columns = form.items.filter((i) => onOrder.has(i.id));
  const personalized = columns.some((c) => c.personalizable);
  const players = form.players.filter((p) => form.lines.some((l) => l.playerId === p.id));
  const lineAt = new Map(form.lines.map((l) => [`${l.playerId}:${l.itemId}`, l]));
  const personalLine = (playerId: string) =>
    form.lines.find((l) => l.playerId === playerId && columns.find((c) => c.id === l.itemId)?.personalizable);
  const tracking = orderTracking({
    status: order.status,
    approved_at: order.approvedAt,
    production_stage: order.productionStage,
    production_stage_at: order.productionStageAt,
    estimated_delivery_date: order.estimatedDeliveryDate,
  });
  const pieces = form.lines.reduce((n, l) => n + l.quantity, 0);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div>
          <p className="eyebrow">
            <Link href="/club/orders">Team Orders</Link> · TGF-{order.number}
          </p>
          <h1>{order.title}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {team?.name ?? "Team"}
            {order.orderType === "quick" ? " · Quick order (sizes only)" : ""}
          </p>
        </div>
        <StatusPill status={order.status} />
      </div>

      <Notice ok={ok} error={error} />

      {order.status === "payment_pending" && payment?.invoiceUrl && (
        <section className="card hero" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <p className="eyebrow">Approved by The Goal Factory</p>
            <h2 style={{ margin: "4px 0" }}>Pay {money(payment.total)} to start production</h2>
            <p className="muted" style={{ margin: 0 }}>The coach can pay too. Production starts once the payment is received.</p>
          </div>
          <a className="btn primary" href={payment.invoiceUrl} style={{ padding: "14px 22px" }}>Pay now</a>
        </section>
      )}
      {payment?.paidAt && (
        <p className="pill t-good" style={{ alignSelf: "flex-start" }}>
          Paid {money(payment.amountPaid ?? payment.total)} on{" "}
          {new Date(payment.paidAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
        </p>
      )}
      {order.status === "changes_requested" && order.tgfComment && (
        <p className="alert" role="alert"><b>The Goal Factory asked the coach for changes:</b> {order.tgfComment}</p>
      )}
      {order.status === "rejected" && order.tgfComment && (
        <p className="alert" role="alert"><b>Rejected:</b> {order.tgfComment}</p>
      )}

      {tracking && <OrderTimeline tracking={tracking} trackingNumber={order.trackingNumber} />}

      <div className="grid">
        <div className="card stat"><div className="n">{order.orderType === "quick" ? "—" : players.length}</div><span className="muted">Players</span></div>
        <div className="card stat"><div className="n">{pieces}</div><span className="muted">Pieces</span></div>
        <div className="card stat"><div className="n">{money(order.total)}</div><span className="muted">Total at club prices</span></div>
      </div>

      {players.length > 0 && (
        <div className="tblwrap">
          <table>
            <thead>
              <tr>
                <th>Player</th>
                {personalized && <th>#</th>}
                {personalized && <th>Name on back</th>}
                {columns.map((c) => <th key={c.id}>{c.title}</th>)}
              </tr>
            </thead>
            <tbody>
              {players.map((p) => {
                const pl = personalLine(p.id);
                return (
                  <tr key={p.id}>
                    <td>{p.firstName} {p.lastName}</td>
                    {personalized && <td><b>{pl?.number ?? "—"}</b></td>}
                    {personalized && <td>{pl?.nameOnBack ?? "—"}</td>}
                    {columns.map((c) => {
                      const line = lineAt.get(`${p.id}:${c.id}`);
                      return <td key={c.id}>{line ? (line.variantId ? sizeName.get(line.variantId) : "?") : "—"}</td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Summary rows={rows} total={order.total} />

      {order.notes && <p className="card" style={{ margin: 0 }}><b>Coach notes:</b> {order.notes}</p>}

      {form.history.length > 0 && (
        <section className="card">
          <h2 style={{ marginTop: 0 }}>History</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {form.history.map((h, i) => (
              <li key={i}>
                {when(h.at)} · {STATUS_LABEL[h.toStatus]}
                {h.comment ? ` · “${h.comment}”` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
