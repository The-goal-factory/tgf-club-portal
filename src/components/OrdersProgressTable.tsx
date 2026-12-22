import Link from "next/link";
import { ProgressCell } from "@/components/Progress";
import type { OrderSummary } from "@/modules/orders/queries";

const money = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });

/** Club order tables (redesign): status becomes "Progress" with the 7-segment bar. */
export function OrdersProgressTable({ orders, linkBase, showTeam = true }: { orders: OrderSummary[]; linkBase: string; showTeam?: boolean }) {
  if (!orders.length) return <div className="card pad muted">No orders yet.</div>;
  return (
    <div className="tblwrap">
      <table style={{ minWidth: 720 }}>
        <thead>
          <tr>
            <th>Order</th>
            {showTeam && <th>Team</th>}
            <th>Name</th>
            <th>Created</th>
            <th className="r">Total</th>
            <th>Progress</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id} className={o.status === "changes_requested" ? "row-err" : o.status === "club_review" ? "row-warn" : ""}>
              <td><Link href={`${linkBase}/${o.id}`} className="mono" style={{ fontWeight: 600 }}>TGF-{o.order_number}</Link></td>
              {showTeam && <td>{o.team?.name}</td>}
              <td>
                <Link href={`${linkBase}/${o.id}`} style={{ textDecoration: "none", fontWeight: 600 }}>{o.title}</Link>
                {o.order_type === "quick" && <span className="muted" style={{ fontSize: 12 }}> · quick order</span>}
              </td>
              <td className="muted">{day(o.created_at)}</td>
              <td className="r">{money(o.total)}</td>
              <td><ProgressCell order={o} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
