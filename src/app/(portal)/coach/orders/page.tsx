import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { listOrders } from "@/modules/orders/queries";

export default async function CoachOrders() {
  const session = await requireRole("coach");
  const orders = session.teamId ? await listOrders({ teamId: session.teamId }) : [];
  return (
    <>
      <div>
        <p className="eyebrow">Order history</p>
        <h1>Orders</h1>
      </div>
      <OrdersTable orders={orders} />
    </>
  );
}
