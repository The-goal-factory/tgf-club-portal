import type { OrderForm } from "@/modules/orders/form";
import { QUICK_MAX_QTY } from "@/modules/orders/form";
import { saveQuickAction, submitQuickAction } from "../actions";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Quick order: one row per product, one box per size with how many are needed.
 * Read-only once sent. Prices and totals come from the database.
 */
export function QuickOrder({
  form,
  problems,
  showPrices = true,
  toClub = false,
}: {
  form: OrderForm;
  problems: string[];
  showPrices?: boolean;
  /** The order goes to the club admin first (coach in a club with a club admin). */
  toClub?: boolean;
}) {
  const { order, editable } = form;
  const qty = new Map<string, number>();
  for (const l of form.lines) {
    if (l.variantId) qty.set(`${l.itemId}:${l.variantId}`, (qty.get(`${l.itemId}:${l.variantId}`) ?? 0) + l.quantity);
  }
  const itemTotals = form.items
    .map((i) => {
      const pieces = i.sizes.reduce((n, s) => n + (qty.get(`${i.id}:${s.variantId}`) ?? 0), 0);
      return { item: i, pieces, subtotal: form.lines.filter((l) => l.itemId === i.id).reduce((n, l) => n + l.quantity * (l.unitPrice + l.fee), 0) };
    });
  const items = editable ? form.items : form.items.filter((i) => itemTotals.find((t) => t.item.id === i.id)!.pieces > 0);
  const pieces = itemTotals.reduce((n, t) => n + t.pieces, 0);

  return (
    <form action={saveQuickAction} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <input type="hidden" name="orderId" value={order.id} />

      {editable && (
        <section className="card" style={{ display: "grid", gap: 14 }}>
          <div className="grid" style={{ alignItems: "end" }}>
            <label className="field">
              Order name
              <input className="input" name="title" required minLength={3} maxLength={80} defaultValue={order.title} />
            </label>
          </div>
          <label className="field">
            Notes for The Goal Factory (optional)
            <textarea className="input" name="notes" rows={2} maxLength={1000} defaultValue={order.notes ?? ""}
              placeholder="e.g. 2 goalkeeper sets in green, numbers 1 and 12" />
          </label>
        </section>
      )}

      <section className="card">
        <h2 style={{ marginTop: 0 }}>How many of each size?</h2>
        {editable && (
          <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>
            Leave a box empty if you don&apos;t need that size. Names and numbers can go in the notes above.
          </p>
        )}
        <div style={{ display: "grid", gap: 14 }}>
          {items.map((i) => {
            const t = itemTotals.find((x) => x.item.id === i.id)!;
            return (
              <div key={i.id} style={{ display: "grid", gridTemplateColumns: "60px 1fr", gap: 12, alignItems: "start", borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                {i.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={i.imageUrl} alt="" className="thumb" />
                ) : (
                  <div className="thumb" style={{ background: "#fff", border: "1px solid var(--line)" }} />
                )}
                <div>
                  <b>{i.title}</b>{" "}
                  <span className="muted">
                    {showPrices
                      ? `· ${money(i.price)} each${t.pieces ? ` · ${t.pieces} pcs · ${money(t.subtotal)}` : ""}`
                      : t.pieces
                        ? `· ${t.pieces} pcs`
                        : ""}
                  </span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                    {i.sizes.map((s) => (
                      <label key={s.variantId} className="field" style={{ width: 74 }}>
                        {s.size}
                        <input
                          className="input"
                          name={`q:${i.id}:${s.variantId}`}
                          type="number"
                          min="0"
                          max={QUICK_MAX_QTY}
                          inputMode="numeric"
                          defaultValue={qty.get(`${i.id}:${s.variantId}`) || ""}
                          disabled={!editable}
                          aria-label={`${i.title} size ${s.size}`}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <span><b>{pieces}</b> pieces</span>
        {showPrices && <span>Total at club prices: <b>{money(order.total)}</b></span>}
      </section>

      {editable && problems.length > 0 && form.lines.length > 0 && (
        <p className="alert">{problems.join(" ")}</p>
      )}

      {editable && (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="btn" type="submit">{showPrices ? "Save and update total" : "Save"}</button>
            <button className="btn primary" type="submit" formAction={submitQuickAction}>
              {toClub ? "Send to club admin for approval" : "Send to The Goal Factory"}
            </button>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            {toClub
              ? "Sending saves your quantities first. Your club admin reviews it before it goes to The Goal Factory."
              : "Sending saves your quantities first. The Goal Factory reviews the order and confirms the final amount."}
          </p>
        </>
      )}
    </form>
  );
}
