import Link from "next/link";
import { Icon } from "@/components/Icon";
import { notFound } from "next/navigation";
import { Notice } from "@/components/Notice";
import { StatusPill } from "@/components/StatusPill";
import { requireWorkspace } from "@/modules/auth/workspace";
import { getOrderForm, NAME_ON_BACK_MAX, orderProblems, type FormLine, type OrderForm } from "@/modules/orders/form";
import { STATUS_LABEL } from "@/modules/orders/status";
import { orderTracking } from "@/modules/orders/tracking";
import { getPayment } from "@/modules/payments/demo";
import { OrderTimeline } from "@/components/OrderTimeline";
import { Summary, summary } from "@/components/OrderSummary";
import { QuickOrder } from "./QuickOrder";
import { addItemAction, deleteDraftAction, removeItemAction, reorderAction, saveOrderAction, submitOrderAction } from "../actions";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const VERSION_LABEL: Record<string, string> = { player: "Player", fan: "Fan" };
const when = (d: string) =>
  new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; count?: string }>;
}) {
  const [{ id }, { ok, error, count }] = await Promise.all([params, searchParams]);
  const { teamId } = await requireWorkspace(id);
  if (!teamId) notFound();
  const [form, payment] = await Promise.all([getOrderForm(id, teamId), getPayment(id)]);
  if (!form) notFound();

  const { order, editable } = form;
  const onOrder = new Set(form.lines.map((l) => l.itemId));
  const columns = form.items.filter((i) => onOrder.has(i.id));
  const addable = form.items.filter((i) => !onOrder.has(i.id));
  const personalized = columns.some((c) => c.personalizable);
  const lineAt = new Map<string, FormLine>(form.lines.map((l) => [`${l.playerId}:${l.itemId}`, l]));
  const firstLine = (playerId: string) => form.lines.find((l) => l.playerId === playerId);
  const personalLine = (playerId: string) =>
    form.lines.find((l) => l.playerId === playerId && columns.find((c) => c.id === l.itemId)?.personalizable);
  const problems = orderProblems(form);
  const tracking = orderTracking({
    status: order.status,
    approved_at: order.approvedAt,
    production_stage: order.productionStage,
    production_stage_at: order.productionStageAt,
    estimated_delivery_date: order.estimatedDeliveryDate,
  });
  const rows = summary(form);
  const sizeName = new Map(form.items.flatMap((i) => i.sizes.map((s) => [s.variantId, s.size] as const)));

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div>
          <p className="eyebrow">
            <Link href="/coach/orders">Orders</Link> · TGF-{order.number}
          </p>
          <h1>{order.title}</h1>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {!["draft", "changes_requested"].includes(order.status) && (
            <form action={reorderAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <button className="btn" type="submit" title="Start a new draft with the same products, sizes and names">Reorder</button>
            </form>
          )}
          <StatusPill status={order.status} />
        </div>
      </div>

      <Notice ok={ok} error={error} count={count} />

      {order.status === "changes_requested" && order.tgfComment && (
        <p className="alert" role="alert">
          <b>The Goal Factory asked for changes:</b> {order.tgfComment}
        </p>
      )}
      {order.status === "rejected" && order.tgfComment && (
        <p className="alert" role="alert"><b>Rejected:</b> {order.tgfComment}</p>
      )}

      {order.status === "payment_pending" && payment?.invoiceUrl && (
        <section className="card hero" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <p className="eyebrow">Approved by The Goal Factory</p>
            <h2 style={{ margin: "4px 0" }}>Pay ${payment.total.toLocaleString("en-US", { minimumFractionDigits: 2 })} to start production</h2>
            <p className="muted" style={{ margin: 0 }}>Production and delivery dates start counting once the payment is received.</p>
          </div>
          <a className="btn primary" href={payment.invoiceUrl} style={{ padding: "14px 22px" }}>Pay now</a>
        </section>
      )}
      {payment?.paidAt && (
        <p className="pill t-good" style={{ alignSelf: "flex-start" }}>
          Paid on {new Date(payment.paidAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
        </p>
      )}

      {tracking && <OrderTimeline tracking={tracking} trackingNumber={order.trackingNumber} />}

      {order.orderType === "quick" ? (
        <QuickOrder form={form} problems={problems} />
      ) : editable ? (
        <form action={saveOrderAction} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <input type="hidden" name="orderId" value={order.id} />

          <section className="card" style={{ display: "grid", gap: 14 }}>
            <div className="grid" style={{ alignItems: "end" }}>
              <label className="field">
                Order name
                <input className="input" name="title" required minLength={3} maxLength={80} defaultValue={order.title} />
              </label>
            </div>
            <label className="field">
              Notes for The Goal Factory (optional)
              <textarea className="input" name="notes" rows={2} maxLength={1000} defaultValue={order.notes ?? ""} />
            </label>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              Pick a size for each player, or &quot;—&quot; if they don&apos;t need that item.
              {personalized && ` Name on back: up to ${NAME_ON_BACK_MAX} characters. What you type is what gets printed, so check the spelling.`}
              {form.personalizationFee > 0 && ` Personalization adds ${money(form.personalizationFee)} per item with a name.`}
            </p>
            <div className="tblwrap">
              <table>
                <thead>
                  <tr>
                    <th>Player</th>
                    {personalized && <th>#</th>}
                    {personalized && <th>Name on back</th>}
                    {columns.map((c) => (
                      <th key={c.id} className="colhead">
                        <div className="colhead__top">
                          {c.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={c.imageUrl} alt="" className="colhead__img" />
                          ) : (
                            <span className="colhead__img colhead__img--empty"><Icon name="shirt" /></span>
                          )}
                          <button
                            className="colhead__remove"
                            type="submit"
                            formAction={removeItemAction}
                            name="removeItemId"
                            value={c.id}
                            title={`Remove ${c.title} from this order`}
                            aria-label={`Remove ${c.title} from this order`}
                          >
                            <Icon name="x" />
                          </button>
                        </div>
                        <div className="colhead__title">{c.title}</div>
                        <div className="colhead__meta">
                          {money(c.price)}
                          {c.version ? ` · ${VERSION_LABEL[c.version]}` : ""}
                        </div>
                      </th>
                    ))}
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {form.players.map((p) => {
                    const pl = personalLine(p.id);
                    return (
                      <tr key={p.id}>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <input type="hidden" name="player" value={p.id} />
                          {p.firstName} {p.lastName}
                          {!p.active && <span className="muted"> (removed from roster)</span>}
                        </td>
                        {personalized && (
                          <td>
                            <input
                              className="input"
                              name={`num:${p.id}`}
                              type="number"
                              min="0"
                              max="999"
                              defaultValue={pl?.number ?? p.number ?? ""}
                              style={{ width: 70 }}
                              aria-label={`Number for ${p.firstName} ${p.lastName}`}
                            />
                          </td>
                        )}
                        {personalized && (
                          <td>
                            <input
                              className="input"
                              name={`name:${p.id}`}
                              maxLength={NAME_ON_BACK_MAX}
                              defaultValue={pl?.nameOnBack ?? ""}
                              style={{ width: 140, textTransform: "uppercase" }}
                              aria-label={`Name on back for ${p.firstName} ${p.lastName}`}
                            />
                          </td>
                        )}
                        {columns.map((c) => {
                          const line = lineAt.get(`${p.id}:${c.id}`);
                          const value = line ? (line.variantId ?? "?") : "";
                          return (
                            <td key={c.id}>
                              <select
                                className="input"
                                name={`cell:${p.id}:${c.id}`}
                                defaultValue={value}
                                aria-label={`${c.title} size for ${p.firstName} ${p.lastName}`}
                                style={value === "?" ? { borderColor: "var(--warn)" } : undefined}
                              >
                                <option value="">—</option>
                                <option value="?">Size?</option>
                                {c.sizes.map((s) => (
                                  <option key={s.variantId} value={s.variantId}>{s.size}</option>
                                ))}
                              </select>
                            </td>
                          );
                        })}
                        <td>
                          <input
                            className="input"
                            name={`note:${p.id}`}
                            maxLength={300}
                            defaultValue={firstLine(p.id)?.notes ?? ""}
                            placeholder="e.g. long sleeve"
                            style={{ width: 160 }}
                            aria-label={`Note for ${p.firstName} ${p.lastName}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {addable.length > 0 && (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <select className="input" name="addItemId" defaultValue={addable[0].id} aria-label="Product to add" style={{ maxWidth: 320 }}>
                  {addable.map((i) => (
                    <option key={i.id} value={i.id}>{i.title} · {money(i.price)}</option>
                  ))}
                </select>
                <button className="btn" type="submit" formAction={addItemAction}>Add product for everyone</button>
              </div>
            )}
          </section>

          <Summary rows={rows} total={order.total} />

          {problems.length > 0 && (
            <div className="card" style={{ borderColor: "var(--warn)" }}>
              <b>Before you send it:</b>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {problems.map((p) => <li key={p}>{p}</li>)}
              </ul>
            </div>
          )}

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="btn" type="submit">Save draft</button>
            <button className="btn primary" type="submit" formAction={submitOrderAction}>
              Send to The Goal Factory
            </button>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            Sending saves your changes first. After that the order is locked; if something needs fixing, TGF will send it back to you.
          </p>
        </form>
      ) : (
        <>
          <div className="tblwrap">
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  {personalized && <th>#</th>}
                  {personalized && <th>Name on back</th>}
                  {columns.map((c) => (
                    <th key={c.id} className="colhead">
                      {c.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.imageUrl} alt="" className="colhead__img" />
                      )}
                      <div className="colhead__title">{c.title}</div>
                    </th>
                  ))}
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {form.players
                  .filter((p) => form.lines.some((l) => l.playerId === p.id))
                  .map((p) => {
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
                        <td>{firstLine(p.id)?.notes ?? ""}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <Summary rows={rows} total={order.total} />
        </>
      )}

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

      {order.status === "draft" && (
        <details>
          <summary className="muted" style={{ cursor: "pointer" }}>Delete this draft</summary>
          <form action={deleteDraftAction} style={{ marginTop: 8 }}>
            <input type="hidden" name="orderId" value={order.id} />
            <button className="btn" type="submit">Yes, delete the draft</button>
          </form>
        </details>
      )}
    </>
  );
}
