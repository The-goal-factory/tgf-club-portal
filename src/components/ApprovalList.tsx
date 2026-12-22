import Link from "next/link";
import { Icon } from "@/components/Icon";
import type { OrderSummary } from "@/modules/orders/queries";

const money = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Club admins: coaches' orders waiting for club approval, each linking to its approval card. */
export function ApprovalList({ orders }: { orders: OrderSummary[] }) {
  const waiting = orders.filter((o) => o.status === "club_review");
  if (!waiting.length) return null;
  return (
    <section className="approval-list" aria-labelledby="needs-approval">
      <div className="approval__head" style={{ padding: "16px 18px 6px" }}>
        <span className="approval__icon"><Icon name="shield" /></span>
        <div>
          <h2 id="needs-approval" className="h" style={{ fontSize: 22 }}>
            {waiting.length === 1 ? "1 order needs your approval" : `${waiting.length} orders need your approval`}
          </h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 14 }}>
            Your coaches sent these. They reach The Goal Factory once you approve them.
          </p>
        </div>
      </div>
      {waiting.map((o) => (
        <Link key={o.id} href={`/club/orders/${o.id}`} className="approval-list__row">
          <span className="mono" style={{ fontSize: 13 }}>TGF-{o.order_number}</span>
          <span className="grow">
            <strong>{o.title}</strong>
            <span className="muted" style={{ fontSize: 13 }}> · {o.team?.name ?? "Team"}{o.order_type === "quick" ? " · quick order" : ""}</span>
          </span>
          <strong>{money(o.total)}</strong>
          <span className="btn btn--primary" style={{ minHeight: 36, padding: "0 14px" }}>Review</span>
        </Link>
      ))}
    </section>
  );
}
