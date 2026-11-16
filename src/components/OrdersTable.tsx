import type { OrderSummary } from "@/modules/orders/queries";
import { StatusPill } from "./StatusPill";

const money = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—";

export function OrdersTable({ orders, showClub = false }: { orders: OrderSummary[]; showClub?: boolean }) {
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
            <th className="r">Total</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td><b>TGF-{o.order_number}</b></td>
              {showClub && <td>{o.club?.name}</td>}
              <td>{o.team?.name}</td>
              <td>{o.title}</td>
              <td>{date(o.created_at)}</td>
              <td>{date(o.requested_delivery_date)}</td>
              <td className="r">{money(o.total)}</td>
              <td><StatusPill status={o.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
