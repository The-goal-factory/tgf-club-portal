import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { Summary, summary } from "@/components/OrderSummary";
import { StageList, TrackBlock } from "@/components/Progress";
import { StatusPill } from "@/components/StatusPill";
import { requireRole } from "@/modules/auth/session";
import { getTeam } from "@/modules/clubs/queries";
import { changesRequestedBy, getOrderForm } from "@/modules/orders/form";
import { clubDecisionAction } from "../actions";
import { orderProgress } from "@/modules/orders/progress";
import { STATUS_LABEL } from "@/modules/orders/status";
import { getPayment } from "@/modules/payments/demo";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDay = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
const shortDay = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
const when = (d: string) =>
  new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

/** Club admins follow every team order of their club (redesign: Main / OrderChanges). Read-only. */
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
  const pieces = form.lines.reduce((n, l) => n + l.quantity, 0);
  const progress = orderProgress({
    status: order.status,
    submitted_at: order.submittedAt,
    approved_at: order.approvedAt,
    production_stage: order.productionStage,
    production_stage_at: order.productionStageAt,
    estimated_delivery_date: order.estimatedDeliveryDate,
  });
  const by = changesRequestedBy(form);
  const note =
    by === "club" ? `You asked the coach: ${order.clubComment ?? ""}` : ["changes_requested", "rejected"].includes(order.status) ? order.tgfComment : null;
  const history = [...form.history].reverse();

  return (
    <>
      <header className="row between" style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
        <div>
          <p className="eb"><Link href="/club/orders">Team orders</Link> · <span className="mono">TGF-{order.number}</span></p>
          <h1 className="h" style={{ fontSize: 48, marginTop: 10 }}>{order.title}</h1>
          <p className="muted" style={{ margin: "10px 0 0" }}>
            {team?.name ?? "Team"} · {order.orderType === "quick" ? "Quick order (sizes only)" : `${players.length} players`} · {pieces} pieces
          </p>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {payment?.paidAt && (
            <span className="chip chip--ok"><Icon name="check" />Paid {money(payment.amountPaid ?? payment.due)} · {shortDay(payment.paidAt)}</span>
          )}
          <StatusPill status={order.status} />
          {["draft", "changes_requested", "club_review"].includes(order.status) ? (
            <Link href={`/coach/orders/${id}`} className="btn btn--primary">Edit order</Link>
          ) : (
            <Link href={`/coach/orders/${id}`} className="btn">Coach view</Link>
          )}
        </div>
      </header>

      <Notice ok={ok} error={error} />

      {order.status === "club_review" && (
        <section className="approval" aria-labelledby="approval-title">
          <div className="approval__head">
            <span className="approval__icon"><Icon name="shield" /></span>
            <div>
              <h2 id="approval-title" className="h" style={{ fontSize: 24 }}>Your approval is needed</h2>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                The coach sent this order for {money(order.total)}. Check players, sizes and products below.
                Once you approve it, it goes to The Goal Factory.
              </p>
            </div>
          </div>
          <form action={clubDecisionAction} className="approval__form">
            <input type="hidden" name="orderId" value={id} />
            <label className="field grow" style={{ minWidth: 240 }}>
              <span>Comment for the coach (needed to send it back)</span>
              <input className="input" name="comment" maxLength={500} placeholder="e.g. Add the two new players before sending" />
            </label>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <button className="btn" type="submit" name="decision" value="send_back">Send back to coach</button>
              <button className="btn btn--primary" type="submit" name="decision" value="approve">
                <Icon name="check" />Approve and send to TGF
              </button>
            </div>
          </form>
        </section>
      )}

      {order.status === "payment_pending" && payment?.invoiceUrl && (
        <div className="notice">
          <Icon name="card" />
          <div className="grow" style={{ minWidth: 220 }}>
            <strong>Approved by The Goal Factory. Pay {money(payment.due)} to start production{payment.fee > 0 ? ` (includes ${money(payment.fee)} transaction fee)` : ""}.</strong>
            <div style={{ fontSize: 13 }}>Production starts once the payment is received.</div>
          </div>
          <a className="btn btn--primary" href={payment.invoiceUrl}>Pay now</a>
        </div>
      )}

      <TrackBlock progress={progress} orderedOn={order.submittedAt ? longDay(order.submittedAt) : null} note={note} />

      {progress.kind === "production" ? (
        <div className="side-by">
          <section className="main-col">
            <h2 className="h" style={{ fontSize: 26, marginBottom: 16 }}>Stage by stage</h2>
            <StageList progress={progress} />
          </section>
          <aside className="aside-col">
            {order.trackingNumber && (
              <div className="card pad">
                <h2 className="h" style={{ fontSize: 20, marginBottom: 12 }}>Delivery</h2>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>Tracking number</div>
                <div className="mono" style={{ fontSize: 14, marginTop: 2 }}>{order.trackingNumber}</div>
              </div>
            )}
            <div className="card pad">
              <h2 className="h" style={{ fontSize: 20, marginBottom: 12 }}>Order updates</h2>
              <ul className="updates">
                {history.map((h, i) => (
                  <li key={i}>
                    <span style={{ fontWeight: i === 0 ? 600 : 400 }}>{STATUS_LABEL[h.toStatus]}</span>
                    <span className="muted">{when(h.at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      ) : (
        <>
          <section className="totals">
            <div><div className="h">{order.orderType === "quick" ? "—" : players.length}</div><p>Players</p></div>
            <div><div className="h">{pieces}</div><p>Pieces</p></div>
            <div><div className="h">{money(order.total)}</div><p>Total at club prices</p></div>
          </section>
          {players.length > 0 && (
            <section>
              <h2 className="h" style={{ fontSize: 26, marginBottom: 16 }}>Players and sizes</h2>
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
                          {personalized && <td className="mono" style={{ fontWeight: 600 }}>{pl?.number ?? "—"}</td>}
                          {personalized && <td>{pl?.nameOnBack ?? "—"}</td>}
                          {columns.map((c) => {
                            const line = lineAt.get(`${p.id}:${c.id}`);
                            return (
                              <td key={c.id} className="mono">
                                {line ? (line.variantId ? sizeName.get(line.variantId) : "?") : "—"}
                                {line && line.quantity > 1 ? <b> × {line.quantity}</b> : null}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <Summary rows={rows} total={order.total} title="What is in this order" />

      {order.notes && <p className="card pad" style={{ margin: 0 }}><b>Coach notes:</b> {order.notes}</p>}

      {progress.kind === "pre" && history.length > 0 && (
        <section className="card pad">
          <h2 className="h" style={{ fontSize: 20, marginBottom: 12 }}>Order updates</h2>
          <ul className="updates">
            {history.map((h, i) => (
              <li key={i}>
                <span>{STATUS_LABEL[h.toStatus]}{h.comment ? ` · “${h.comment}”` : ""}</span>
                <span className="muted">{when(h.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
