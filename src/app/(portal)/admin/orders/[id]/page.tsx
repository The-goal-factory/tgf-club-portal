import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/Notice";
import { StatusPill } from "@/components/StatusPill";
import { requireRole } from "@/modules/auth/session";
import { getReviewOrder, sizeRun } from "@/modules/orders/review";
import { STATUS_LABEL, TGF_TRANSITIONS, type OrderStatus } from "@/modules/orders/status";
import { moveOrderAction, setTrackingAction } from "../actions";
import { OrderTimeline } from "@/components/OrderTimeline";
import { orderTracking, PRODUCTION_STAGES } from "@/modules/orders/tracking";
import { getPayment } from "@/modules/payments/demo";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—";
const when = (d: string) =>
  new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

/** Button text for each move TGF can make. */
const MOVE_LABEL: Partial<Record<OrderStatus, string>> = {
  payment_pending: "Approve & send payment link",
  confirmed: "Approve order",
  in_production: "Start production",
  quality_control: "Move to quality control",
  shipped: "Mark as shipped",
  delivered: "Mark as delivered",
};
const HIDDEN_MOVES: OrderStatus[] = [];

export default async function AdminOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireRole("tgf_admin");
  const [{ id }, { ok, error }] = await Promise.all([params, searchParams]);
  const [order, payment] = await Promise.all([getReviewOrder(id), getPayment(id)]);
  if (!order) notFound();

  const moves = (TGF_TRANSITIONS[order.status] ?? []).filter((m) => !HIDDEN_MOVES.includes(m));
  const forward = moves.filter((m) => MOVE_LABEL[m]);
  const canSendBack = moves.includes("changes_requested");
  const canReject = moves.includes("rejected");
  const run = sizeRun(order);
  const players = new Set(order.lines.map((l) => l.playerName)).size;
  const pieces = order.lines.reduce((n, l) => n + l.quantity, 0);
  const missing = order.lines.filter((l) => !l.size).length;
  const VERSION: Record<string, string> = { player: "Player", fan: "Fan" };
  const tracking = orderTracking({
    status: order.status,
    submitted_at: order.submittedAt,
    approved_at: order.approvedAt,
    production_stage: order.productionStage,
    production_stage_at: order.productionStageAt,
    estimated_delivery_date: order.estimatedDeliveryDate,
  });

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div>
          <p className="eyebrow">
            <Link href="/admin/orders">Team Orders</Link> · TGF-{order.number}
          </p>
          <h1>{order.club} · {order.team}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {order.title}
            {order.orderType === "quick" ? " · Quick order (quantities by size, no player names)" : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <StatusPill status={order.status} />
          {order.status !== "draft" && (
            <a className="btn primary" href={`/admin/orders/${order.id}/export`}>Export for factory (.xlsx)</a>
          )}
        </div>
      </div>

      <Notice ok={ok} error={error} />

      <div className="grid">
        <div className="card stat"><div className="n">{order.orderType === "quick" ? "—" : players}</div><span className="muted">{order.orderType === "quick" ? "Players (quick order, sizes only)" : "Players"}</span></div>
        <div className="card stat"><div className="n">{pieces}</div><span className="muted">Pieces</span></div>
        <div className="card stat"><div className="n">{money(order.total)}</div><span className="muted">Total at club prices</span></div>
      </div>

      <section className="card" style={{ display: "grid", gap: 6 }}>
        <div><b>Coach:</b> {[order.coachName, order.coachEmail].filter(Boolean).join(" · ") || "—"}</div>
        <div><b>Season:</b> {order.season ?? "—"} · <b>Submitted:</b> {day(order.submittedAt)}</div>
        {order.approvedAt && <div><b>Approved:</b> {day(order.approvedAt)}</div>}
        {order.trackingNumber && <div><b>Tracking:</b> {order.trackingNumber}</div>}
        {order.notes && <div><b>Coach notes:</b> {order.notes}</div>}
        {order.personalizationFee > 0 && <div><b>Personalization fee:</b> {money(order.personalizationFee)} per name</div>}
        {order.tgfComment && <div><b>Last TGF comment:</b> {order.tgfComment}</div>}
      </section>

      {payment?.invoiceUrl && (
        <section className="card" style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>Payment</p>
            {payment.paidAt ? (
              <div><b>Paid</b> · {money(payment.amountPaid ?? order.total)} on {day(payment.paidAt)}</div>
            ) : (
              <div><b>Payment link sent</b> {payment.invoiceSentAt ? `on ${day(payment.invoiceSentAt)}` : ""} · waiting for the club to pay {money(order.total)}</div>
            )}
          </div>
          <a className="btn" href={payment.invoiceUrl} target="_blank" rel="noreferrer">Open payment link</a>
        </section>
      )}

      {missing > 0 && <p className="alert">{missing} lines have no size. Ask the coach for changes before approving.</p>}

      {(forward.length > 0 || canSendBack || canReject) && (
        <section className="card" style={{ display: "grid", gap: 12 }}>
          <h2 style={{ margin: 0 }}>Next step</h2>
          {forward.length > 0 && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              {forward.map((m) => (
                <form key={m} action={moveOrderAction} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                  <input type="hidden" name="orderId" value={order.id} />
                  <input type="hidden" name="to" value={m} />
                  {m === "shipped" && (
                    <label className="field">
                      Tracking number (optional)
                      <input className="input" name="tracking" maxLength={100} />
                    </label>
                  )}
                  <button className={m === "confirmed" && order.status === "submitted" ? "btn" : "btn primary"} type="submit">
                    {order.status === "payment_pending" && m === "confirmed" ? "Mark as paid (paid outside the portal)" : MOVE_LABEL[m]}
                  </button>
                </form>
              ))}
            </div>
          )}
          {order.status === "submitted" && (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              <b>Approve &amp; send payment link</b>: the club sees a &ldquo;Pay now&rdquo; button and production starts when it pays.
              {" "}<b>Approve order</b>: skip online payment (already paid or invoiced another way). Until Shopify is connected the link opens a test checkout.
            </p>
          )}
          {(canSendBack || canReject) && (
            <form action={moveOrderAction} style={{ display: "grid", gap: 8 }}>
              <input type="hidden" name="orderId" value={order.id} />
              <label className="field">
                Comment for the coach (needed to request changes or reject)
                <textarea className="input" name="comment" rows={2} maxLength={1000} placeholder="e.g. #7 is used twice, please check" />
              </label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {canSendBack && <button className="btn" type="submit" name="to" value="changes_requested">Request changes</button>}
                {canReject && <button className="btn" type="submit" name="to" value="rejected">Reject order</button>}
              </div>
            </form>
          )}
        </section>
      )}

      {tracking && (
        <>
          <OrderTimeline tracking={tracking} trackingNumber={order.trackingNumber} />
          <section className="card">
            <h2 style={{ marginTop: 0 }}>Update tracking for the club</h2>
            <form action={setTrackingAction} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
              <input type="hidden" name="orderId" value={order.id} />
              <label className="field">
                Current stage (internal)
                <select className="input" name="stage" defaultValue={order.productionStage ?? ""}>
                  <option value="">Automatic (from usual times)</option>
                  {PRODUCTION_STAGES.map((s, i) => (
                    <option key={s.key} value={s.key}>
                      {s.label} — club sees &quot;{i < 3 ? "In Production" : "On its way"}&quot;
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Estimated delivery (optional)
                <input className="input" type="date" name="eta" defaultValue={order.estimatedDeliveryDate ?? ""} />
              </label>
              <button className="btn primary" type="submit">Save tracking</button>
            </form>
            <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
              Confirm the real stage when it changes, for example if the factory is behind. Later dates are recalculated from it.
            </p>
          </section>
        </>
      )}

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Size run</h2>
        <div className="tblwrap">
          <table>
            <thead>
              <tr>
                <th>Product</th><th>Version</th>
                {run.sizes.map((s) => <th key={s} className="r">{s}</th>)}
                <th className="r">Total</th>
              </tr>
            </thead>
            <tbody>
              {run.products.map((p) => (
                <tr key={`${p.product}|${p.version}`}>
                  <td><b>{p.product}</b></td>
                  <td>{p.version ? VERSION[p.version] : "—"}</td>
                  {run.sizes.map((s) => <td key={s} className="r">{p.counts.get(s) ?? ""}</td>)}
                  <td className="r"><b>{[...p.counts.values()].reduce((a, b) => a + b, 0)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Player list</h2>
        <div className="tblwrap">
          <table>
            <thead>
              <tr><th>Player</th><th>Name on back</th><th>#</th><th>Product</th><th>Size</th><th className="r">Qty</th><th className="r">Price</th><th>Comments</th></tr>
            </thead>
            <tbody>
              {order.lines.map((l) => (
                <tr key={l.id}>
                  <td>{l.playerName}</td>
                  <td>{l.nameOnBack ?? ""}</td>
                  <td>{l.number ?? ""}</td>
                  <td>{l.product}{l.version ? ` (${VERSION[l.version]})` : ""}</td>
                  <td>{l.size ?? <span style={{ color: "var(--err)" }}>No size</span>}</td>
                  <td className="r">{l.quantity}</td>
                  <td className="r">{money(l.unitPrice + l.fee)}</td>
                  <td>{l.notes ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {order.history.length > 0 && (
        <section className="card">
          <h2 style={{ marginTop: 0 }}>History</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {order.history.map((h, i) => (
              <li key={i}>
                {when(h.at)} · {STATUS_LABEL[h.toStatus]}
                {h.by ? ` · ${h.by}` : ""}
                {h.comment ? ` · “${h.comment}”` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
