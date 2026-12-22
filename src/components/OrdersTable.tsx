import type { OrderSummary } from "@/modules/orders/queries";
import Link from "next/link";
import { orderTracking, PRODUCTION_STAGES, shortDate } from "@/modules/orders/tracking";
import { StatusPill } from "./StatusPill";

/** "Sewing · est. Jan 18" once in production. Delivery dates are set by TGF's production times. */
function delivery(o: OrderSummary) {
  const t = orderTracking(o);
  if (!t) return o.status === "rejected" ? "—" : "Dated once in production";
  if (o.status === "delivered") return "Delivered";
  const current = t.steps.find((s) => s.state === "current");
  const stage = PRODUCTION_STAGES.find((s) => s.key === current?.key)?.label;
  return `${stage ? `${stage} · ` : ""}est. ${shortDate(t.estimatedDelivery)}`;
}

const money = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—";

export function OrdersTable({
  orders,
  showClub = false,
  linkBase,
  showPrices = true,
}: {
  orders: OrderSummary[];
  showClub?: boolean;
  /** When set, the order number links to `${linkBase}/${id}`. */
  linkBase?: string;
  /** false for coaches: no totals. */
  showPrices?: boolean;
}) {
  if (!orders.length) return <div className="card muted">No orders yet.</div>;
  return (
    <div className="tblwrap">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            {showClub && <th>Club</th>}
            <th>Team</th>
            <th>Name</th>
            <th>Created</th>
            <th>Delivery</th>
            {showPrices && <th className="r">Total</th>}
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td>
                {linkBase ? (
                  <Link href={`${linkBase}/${o.id}`}><b>TGF-{o.order_number}</b></Link>
                ) : (
                  <b>TGF-{o.order_number}</b>
                )}
              </td>
              {showClub && <td>{o.club?.name}</td>}
              <td>{o.team?.name}</td>
              <td>
                {o.title}
                {o.order_type === "quick" && <span className="muted" style={{ fontSize: 12 }}> · quick order</span>}
              </td>
              <td>{date(o.created_at)}</td>
              <td style={{ whiteSpace: "nowrap" }}>{delivery(o)}</td>
              {showPrices && <td className="r">{money(o.total)}</td>}
              <td><StatusPill status={o.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
