import type { OrderForm } from "@/modules/orders/form";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Size counts and subtotal per product, from the saved lines. */
export function summary(form: OrderForm) {
  const sizeName = new Map(form.items.flatMap((i) => i.sizes.map((s) => [s.variantId, s.size] as const)));
  return form.items
    .map((item) => {
      const lines = form.lines.filter((l) => l.itemId === item.id);
      const counts = new Map<string, number>();
      for (const l of lines) {
        const s = l.variantId ? sizeName.get(l.variantId) ?? "?" : "No size yet";
        counts.set(s, (counts.get(s) ?? 0) + l.quantity);
      }
      const order = item.sizes.map((s) => s.size);
      const sizes = [...counts.entries()].sort((a, b) => {
        const ia = order.indexOf(a[0]);
        const ib = order.indexOf(b[0]);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
      const qty = lines.reduce((n, l) => n + l.quantity, 0);
      const subtotal = lines.reduce((n, l) => n + l.quantity * (l.unitPrice + l.fee), 0);
      const fees = lines.reduce((n, l) => n + l.quantity * l.fee, 0);
      return { item, sizes, qty, subtotal, fees };
    })
    .filter((r) => r.qty > 0);
}


export function Summary({ rows, total, title = "Summary" }: { rows: ReturnType<typeof summary>; total: number; title?: string }) {
  if (!rows.length) return null;
  const fees = rows.reduce((n, r) => n + r.fees, 0);
  return (
    <section className="card">
      <h2 style={{ marginTop: 0, marginBottom: 16 }}>{title}</h2>
      <div className="tblwrap">
        <table>
          <thead>
            <tr><th>Product</th><th>Sizes</th><th className="r">Qty</th><th className="r">Subtotal</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.item.id}>
                <td><b>{r.item.title}</b></td>
                <td style={{ fontSize: 13 }}>{r.sizes.map(([s, n]) => `${n} × ${s}`).join(" · ")}</td>
                <td className="r">{r.qty}</td>
                <td className="r">{money(r.subtotal)}</td>
              </tr>
            ))}
            {fees > 0 && (
              <tr><td colSpan={3} className="muted">Includes personalization</td><td className="r">{money(fees)}</td></tr>
            )}
            <tr>
              <td colSpan={3}><b>Total</b></td>
              <td className="r"><b>{money(total)}</b></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
        Prices are your club&apos;s prices. When The Goal Factory approves the order, the club pays it with a payment link.
      </p>
    </section>
  );
}
