import Link from "next/link";
import { Notice } from "@/components/Notice";
import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { listOrders } from "@/modules/orders/queries";

export default async function CoachOrders({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const session = await requireRole("coach");
  const { ok } = await searchParams;
  const orders = session.teamId ? await listOrders({ teamId: session.teamId }) : [];
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p className="eyebrow">Order history</p>
          <h1>Orders</h1>
        </div>
        <Link className="btn primary" href="/coach/orders/new">New team order</Link>
      </div>
      <Notice ok={ok} />
      <OrdersTable orders={orders} linkBase="/coach/orders" />
    </>
  );
}
