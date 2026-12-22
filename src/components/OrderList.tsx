import Link from "next/link";
import { StatusPill } from "@/components/StatusPill";
import type { OrderSummary } from "@/modules/orders/queries";
import type { OrderExtra } from "@/modules/orders/cards";
import { orderTracking, PRODUCTION_STAGES, shortDate } from "@/modules/orders/tracking";

const money = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

/** What the club needs to know next about an order, in two short lines. */
function nextStep(o: OrderSummary): { top: string; main: string } {
  const t = orderTracking(o);
  if (o.status === "delivered") return { top: "Delivered", main: "Received" };
  if (t) {
    const current = t.steps.find((s) => s.state === "current");
    const stage = PRODUCTION_STAGES.find((s) => s.key === current?.key)?.label ?? "In production";
    return { top: stage, main: `Arrives ${shortDate(t.estimatedDelivery)}` };
  }
  switch (o.status) {
    case "draft": return { top: "Draft", main: "Not sent yet" };
    case "club_review": return { top: "Sent to the club", main: "Waiting for approval" };
    case "submitted": return { top: "Sent to TGF", main: "In review" };
    case "changes_requested": return { top: "TGF asked for changes", main: "Fix and resend" };
    case "payment_pending": return { top: "Approved by TGF", main: "Pay to start" };
    case "rejected": return { top: "Rejected", main: "See TGF's reason" };
    default: return { top: "", main: "" };
  }
}

/** Order rows with a product photo (redesign "Your orders"); stacks into cards on mobile. */
export function OrderList({
  orders,
  extras,
  linkBase,
  showPrices = true,
}: {
  orders: OrderSummary[];
  extras: Map<string, OrderExtra>;
  linkBase: string;
  /** false for coaches: no totals. */
  showPrices?: boolean;
}) {
  if (!orders.length) {
    return (
      <div className="card pad muted" style={{ textAlign: "center" }}>
        No orders yet. Start one above — it stays a draft until you send it.
      </div>
    );
  }
  return (
    <div className="card pad0 olist">
      {orders.map((o) => {
        const x = extras.get(o.id);
        const step = nextStep(o);
        const sub = o.order_type === "quick" ? "Quick order" : x?.players ? `${x.players} players` : "By player";
        return (
          <Link key={o.id} href={`${linkBase}/${o.id}`} className="lrow orow">
            {x?.image ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={x.image} alt="" className="thumb" />
            ) : (
              <span className="thumb" aria-hidden />
            )}
            <div className="grow orow-title">
              <strong>{o.title}</strong>
              <div className="muted" style={{ fontSize: 13 }}>
                <span className="mono">TGF-{o.order_number}</span> · {day(o.created_at)} · {sub}
              </div>
            </div>
            <div className="orow-next">
              <div className="muted">{step.top}</div>
              <strong>{step.main}</strong>
            </div>
            {showPrices && <strong className="orow-total">{money(o.total)}</strong>}
            <span className="orow-chip"><StatusPill status={o.status} /></span>
          </Link>
        );
      })}
    </div>
  );
}
